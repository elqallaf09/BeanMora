import { useLabels } from './ui';
import { useContext, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, View, useWindowDimensions } from './native';
import { publicSupabase as supabase } from './client';
import { loadRoasters, countryLabel, type RoasterItem } from './catalog';
import type { CoffeeItem, RecipeItem } from './data';
import { matchesIndexedSearch } from './core/deepSearch';
import { indexedCoffeeSearchDocument, indexedRoasterSearchDocument } from './searchIndex';
import { CoffeeCard, SectionTitle } from './CoffeeScreens';
import { RecipeCatalog, type RecipeCatalogState } from './RecipeCatalog';
import { Action, Language, Txt, colors, styles } from './ui';

export function SearchScreen({
  recipeOptions,
  intro,
  coffees,
  openCoffee,
  openRecipe,
  openRoaster,
  browseCoffees,
  browseRoasters,
  savedIds,
  saveCoffee,
  initialState,
  remember,
}: {
  recipeOptions?: Omit<ComponentProps<typeof RecipeCatalog>,'open'|'searchResults'|'universal'>;
  intro?: ReactNode;
  coffees: CoffeeItem[];
  savedIds: string[];
  saveCoffee: (coffee: CoffeeItem) => void;
  openCoffee: (coffee: CoffeeItem) => void;
  openRecipe: (recipe: RecipeItem) => void;
  openRoaster: (roaster: RoasterItem) => void;
  initialState?: RecipeCatalogState;
  remember?: (state: RecipeCatalogState) => void;
  browseCoffees: (query: string) => void;
  browseRoasters: (query: string) => void;
}) {
  const i18nUi = useLabels();
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const universal = recipeOptions === undefined;
  const { width } = useWindowDimensions();
  const [roasters, setRoasters] = useState<RoasterItem[]>([]);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    // Recipe-only searches neither display nor fetch the roaster directory.
    if (!universal) return;
    let active = true;
    setBusy(true);
    setError(false);
    if (!supabase) {
      setBusy(false);
      return;
    }
    void loadRoasters(supabase, locale)
      .then((rows) => {
        if (active) setRoasters(rows);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [locale, revision, universal]);
  const renderResults = (query: string) => {
    const matches = coffees.filter(
      (coffee) =>
        coffee.published &&
        coffee.reviewed &&
        (!query.trim() ||
          matchesIndexedSearch(indexedCoffeeSearchDocument(coffee), query)),
    );
    const matchedRoasters = new Set(matches.map((c) => c.roasterId));
    const roasterMatches = roasters.filter(
      (r) =>
        (!query.trim() || matchesIndexedSearch(indexedRoasterSearchDocument(r, locale), query)) ||
        (query.trim() && matchedRoasters.has(r.id)),
    );
    const columns = width >= 600 ? 3 : 2;
    const cardWidth =
      (Math.min(width, 1120) - 36 - (columns - 1) * 12) / columns;
    // A section with nothing found is left out, so the results that exist come first.
    const showCoffees = !query.trim() || matches.length > 0;
    const showRoasters = !query.trim() || roasterMatches.length > 0 || busy || error;
    return (
      <View testID="universal-search-results" style={{ gap: 12 }}>
        {showCoffees ? <>
        <SectionTitle
          title={`${ar ? 'البن والإيحاءات' : i18nUi('البن والإيحاءات', 'Coffees & tasting notes')} · ${matches.length}`}
        />
        <View
          style={{
            flexDirection: ar ? 'row-reverse' : 'row',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          {matches.slice(0, columns * 2).map((c) => (
            <CoffeeCard
              key={c.kind + c.id}
              item={c}
              width={cardWidth}
              saved={savedIds.includes(c.beanId ?? c.id)}
              open={() => openCoffee(c)}
              save={() => saveCoffee(c)}
            />
          ))}
        </View>
        {!matches.length ? (
          <Txt style={styles.muted}>
            {ar
              ? 'لا يوجد بن مطابق في الكتالوغ الحالي.'
              : i18nUi('لا يوجد بن مطابق في الكتالوغ الحالي.', 'No matching coffee in the current catalog.')}
          </Txt>
        ) : null}
        <Action
          title={ar ? 'عرض كل نتائج البن' : i18nUi('عرض كل نتائج البن', 'View all coffee results')}
          onPress={() => browseCoffees(query)}
        />
        </> : null}
        {showRoasters ? <>
        <SectionTitle
          title={`${ar ? 'المحامص' : i18nUi('المحامص', 'Roasters')} · ${roasterMatches.length}`}
        />
        <View style={{ gap: 8 }}>
          {roasterMatches.slice(0, 4).map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={r.name}
              onPress={() => openRoaster(r)}
              style={[styles.card, { padding: 14 }]}
            >
              <Txt style={{ fontWeight: '700' }}>{r.name}</Txt>
              <Txt style={styles.muted}>{countryLabel(r.country, locale)}</Txt>
              {query.trim() && matchedRoasters.has(r.id) ? (
                <Txt style={{ color: colors.teal, fontSize: 12 }}>
                  {ar
                    ? 'لديها بن يطابق بحثك'
                    : i18nUi('لديها بن يطابق بحثك', 'Has coffee matching your search')}
                </Txt>
              ) : null}
            </Pressable>
          ))}
        </View>
        {busy ? (
          <Txt style={styles.muted}>
            {ar ? 'جارٍ تحميل المحامص…' : i18nUi('جارٍ تحميل المحامص…', 'Loading roasters…')}
          </Txt>
        ) : null}
        {error ? (
          <Action
            title={ar ? 'إعادة تحميل المحامص' : i18nUi('إعادة تحميل المحامص', 'Retry roasters')}
            onPress={() => setRevision((v) => v + 1)}
          />
        ) : null}
        <Action
          title={ar ? 'عرض كل نتائج المحامص' : i18nUi('عرض كل نتائج المحامص', 'View all roaster results')}
          onPress={() => browseRoasters(query)}
        />
        </> : null}
        <SectionTitle title={ar ? 'الوصفات المطابقة' : i18nUi('الوصفات المطابقة', 'Matching recipes')} />
        <Txt style={styles.muted}>
          {ar
            ? 'فلاتر التحضير والتقديم أدناه تخص الوصفات. الوصفات تبحث في المكتبة كاملة.'
            : i18nUi('فلاتر التحضير والتقديم أدناه تخص الوصفات. الوصفات تبحث في المكتبة كاملة.', 'Brew and serving filters apply to recipes. Recipes search the full library.')}
        </Txt>
      </View>
    );
  };
  return (
    <RecipeCatalog {...recipeOptions} intro={intro} scanCoffees={coffees} initialState={initialState} remember={remember} universal={universal} open={openRecipe} searchResults={universal ? renderResults : undefined} />
  );
}
