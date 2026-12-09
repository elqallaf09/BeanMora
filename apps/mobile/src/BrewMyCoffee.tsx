import { useLabels } from './ui';
import { contentLocale } from './localeText';
import { useContext, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from './native';
import { supabase, publicSupabase } from './client';
import {
  mapRecipe,
  type CoffeeItem,
  type RecipeItem,
  type RecipeRow,
} from './data';
import { CoffeePhoto } from './CoffeeScreens';
import { Action, Language, Txt, Icon, colors, styles } from './ui';
import { coffeeRecipesPageQuery } from './useCoffeeRecipes';
import {
  isMethod,
  recommendRecipes,
  type Method,
  type Profile,
} from './core/engine';
import { methods } from './copy';
import { METHODS } from './core/engine';
import { SelectionMenu } from './SelectionMenu';
import { XBloomPlanner, type XBloomSeed } from './XBloomPlanner';
import { useBrewStarter } from './useBrewStarter';
import { recipeQuickFacts } from './recipeQuickFacts';

type InventoryRow = {
  id: string;
  roasted_product_id: string | null;
  legacy_bean_id: string | null;
  preferred_recipe_id: string | null;
  last_grind_setting: string | null;
  remaining_weight_grams: number | null;
  opened_at: string | null;
  updated_at: string;
};
type Candidate = { recipe: RecipeItem; style: string | null; exact: boolean; general?: boolean };
type Serving = 'all' | 'hot' | 'cold_or_iced';

function CoffeeXBloomFallback({ coffee, coffees, serving, openRecipe }: {
  coffee: CoffeeItem; coffees: CoffeeItem[]; serving: Serving; openRecipe: (recipe: RecipeItem) => void;
}) {
  const label = useLabels();
  const [seed, setSeed] = useState<XBloomSeed>();
  if (seed) return <XBloomPlanner initialOpen seed={seed} coffees={coffees} openRecipe={openRecipe} />;
  return <Action title={label('ولّد وصفة xBloom لهذا البن', 'Generate an xBloom recipe for this coffee')}
    onPress={() => setSeed({ nonce: 1, coffee: coffee.name, origin: coffee.origin, notes: coffee.flavors,
      serving: serving === 'cold_or_iced' ? serving : 'hot' })} />;
}

export function BrewMyCoffee({
  userId,
  coffees,
  profile,
  login,
  browse,
  openRecipe,
}: {
  userId: string | null;
  coffees: CoffeeItem[];
  profile: Profile;
  login: () => void;
  browse: () => void;
  openRecipe: (r: RecipeItem) => void;
}) {
  const i18nUi = useLabels();
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const [inventoryState, setInventory] = useState<{
    owner: string | null;
    rows: InventoryRow[];
  }>({ owner: userId, rows: [] });
  const [busy, setBusy] = useState(Boolean(userId));
  const [error, setError] = useState('');
  const inventory = inventoryState.owner === userId ? inventoryState.rows : [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [method, setMethod] = useState<Method | undefined>();
  const [methodTouched, setMethodTouched] = useState(false);
  const [serving, setServing] = useState<Serving>('all');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidateScope, setCandidateScope] = useState<string | null>(null);
  const [recipesBusy, setRecipesBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [recipePage, setRecipePage] = useState(0);
  const [moreRecipes, setMoreRecipes] = useState(false);
  const [methodsReady, setMethodsReady] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const client = supabase;
    if (!userId || !client) {
      setInventory({ owner: userId, rows: [] });
      setBusy(false);
      return;
    }
    setBusy(true);
    setError('');
    const run = async () => {
      try {
        const { data, error } = await client
          .from('user_bean_inventory')
          .select(
            'id,roasted_product_id,legacy_bean_id,preferred_recipe_id,last_grind_setting,remaining_weight_grams,opened_at,updated_at',
          )
          .eq('user_id', userId)
          .is('archived_at', null)
          .order('opened_at', { ascending: false, nullsFirst: false })
          .order('updated_at', { ascending: false })
          .limit(200)
          .abortSignal(controller.signal);
        if (!active) return;
        if (error) throw error;
        const rows = ((data ?? []) as InventoryRow[]).filter(
          (row) => row.remaining_weight_grams!==0,
        );
        setInventory({ owner: userId, rows });
        setSelectedId((current) =>
          current && (rows.some((r) => r.id === current) || current.startsWith('catalog:'))
            ? current
            : (rows[0]?.id ?? null),
        );
      } catch {
        if (active)
          setError(ar ? 'تعذّر تحميل أكياسك.' : i18nUi('تعذّر تحميل أكياسك.', 'Could not load your bags.'));
      } finally {
        if (active) setBusy(false);
      }
    };
    void run();
    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, ar, revision, i18nUi]);

  const catalogRows: InventoryRow[] = coffees.map(item => ({ id: 'catalog:' + item.kind + ':' + item.id, roasted_product_id: item.kind === 'product' ? item.id : null, legacy_bean_id: item.beanId ?? item.id, preferred_recipe_id: null, last_grind_setting: null, remaining_weight_grams: null, opened_at: null, updated_at: '' }));
  const choices = [...inventory, ...catalogRows];
  const selected = choices.find(row => row.id === selectedId) ?? (busy ? null : choices[0] ?? null);
  useEffect(() => {
    if (!busy && (!selectedId || !choices.some(row => row.id === selectedId))) setSelectedId(choices[0]?.id ?? null);
  }, [busy, userId, coffees, inventory, selectedId]);
  const coffeeFor = (row: InventoryRow | null) =>
    row
      ? (coffees.find((c) => row.id.startsWith('catalog:') ? row.id === 'catalog:' + c.kind + ':' + c.id :
          row.roasted_product_id
            ? c.kind === 'product' && c.id === row.roasted_product_id
            : (c.beanId ?? c.id) === row.legacy_bean_id,
        ) ?? null)
      : null;
  const coffee = coffeeFor(selected);
  const availableMethods = [...METHODS];

  useEffect(() => {
    if (!availableMethods.length) {
      setMethod(undefined);
      return;
    }
    if (!methodTouched && !methodsReady) return;
    const preferred = (
      candidates.find(
        (row) => row.recipe.id === selected?.preferred_recipe_id,
      ) ?? candidates[0]
    )?.recipe.method;
    if (!methodTouched && preferred && availableMethods.includes(preferred)) {
      setMethod(preferred);
      return;
    }
    setMethod((current) =>
      current && availableMethods.includes(current)
        ? current
        : availableMethods[0],
    );
  }, [
    selectedId,
    availableMethods.join('|'),
    selected?.preferred_recipe_id,
    methodTouched,
    methodsReady,
    candidates,
  ]);

  useEffect(() => {
    setRecipePage(0);
    setMethodsReady(false);
  }, [selectedId, userId]);
  useEffect(() => {
    setRecipePage(0);
  }, [method, serving, locale, revision]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const client = publicSupabase;
    if (recipePage === 0) setCandidates([]);
    setMoreRecipes(false);
    if (!selected || !client) {
      setRecipesBusy(false);
      return;
    }
    setRecipesBusy(true);
    setError('');
    const run = async () => {
      try {
        const queries: PromiseLike<{ data: unknown; error: unknown }>[] = [];
        const scope = {
          id: selected.roasted_product_id ?? selected.legacy_bean_id ?? '',
          kind: selected.roasted_product_id
            ? ('product' as const)
            : ('bean' as const),
          beanId: coffee?.beanId ?? selected.legacy_bean_id,
        };
        const filter = {
          method,
          serving: serving === 'all' ? undefined : serving,
        };
        queries.push(
          coffeeRecipesPageQuery(
            client,
            scope,
            recipePage,
            controller.signal,
            filter,
          ),
        );
        if (recipePage === 0 && selected.preferred_recipe_id)
          queries.push(
            coffeeRecipesPageQuery(client, scope, 0, controller.signal, {
              ...filter,
              recipeId:selected.preferred_recipe_id,
            }),
          );
        const results = await Promise.all(queries);
        if (!active) return;
        const rows: Candidate[] = [];
        if (results.some((result) => result.error))
          setError(
            ar
              ? 'تعذّر تحديث بعض الوصفات. أعد المحاولة.'
              : i18nUi('تعذّر تحديث بعض الوصفات. أعد المحاولة.', 'Some recipes could not update. Try again.'),
          );
        for (const result of results) {
          if (result.error) continue;
          for (const raw of (result.data ?? []) as (RecipeRow & {
            serving_style?: string | null;
          })[]) {
            const recipe = mapRecipe(raw, locale);
            if (!recipe) continue;
            rows.push({
              recipe,
              style: recipe.discovery?.servingStyle ?? null,
              exact: Boolean(
                selected.roasted_product_id &&
                recipe.productId === selected.roasted_product_id,
              ),
            });
          }
        }
        const dedup = [
          ...new Map(rows.map((row) => [row.recipe.id, row])).values(),
        ];
        dedup.sort((a, b) => {
          const prefA = a.recipe.id === selected.preferred_recipe_id ? 1 : 0,
            prefB = b.recipe.id === selected.preferred_recipe_id ? 1 : 0;
          if (prefA !== prefB) return prefB - prefA;
          if (a.exact !== b.exact) return Number(b.exact) - Number(a.exact);
          if (a.recipe.incomplete !== b.recipe.incomplete)
            return Number(a.recipe.incomplete) - Number(b.recipe.incomplete);
          return a.recipe.title.localeCompare(b.recipe.title);
        });
        setCandidates((previous) =>
          recipePage === 0
            ? dedup
            : [
                ...new Map(
                  [...previous, ...dedup].map((row) => [row.recipe.id, row]),
                ).values(),
              ],
        );
        setCandidateScope(selected.id);
        const first = results[0] as {
          data: unknown[] | null;
          error: unknown;
          count?: number | null;
        };
        if (recipePage === 0 && !first.error) setMethodsReady(true);
        setMoreRecipes(
          !first.error &&
            (first.count != null
              ? (recipePage + 1) * 30 < first.count
              : (first.data?.length ?? 0) === 30),
        );
      } catch {
        if (active)
          setError(
            ar
              ? 'تعذّر تحميل وصفات هذا الكيس.'
              : i18nUi('تعذّر تحميل وصفات هذا الكيس.', 'Could not load recipes for this bag.'),
          );
      } finally {
        if (active) setRecipesBusy(false);
      }
    };
    void run();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    selectedId,
    userId,
    coffee?.beanId,
    selected?.preferred_recipe_id,
    locale,
    revision,
    method,
    serving,
    recipePage,
  , i18nUi]);

  const visibleBase = candidates.filter(
    (row) =>
      candidateScope === selected?.id &&
      (!method || row.recipe.method === method) &&
      (serving === 'all' ||
        row.style === serving ||
        (serving === 'cold_or_iced' &&
          ['cold', 'iced'].includes(row.style ?? ''))),
  );
  const personalizedRanks = new Map(
    recommendRecipes(
      visibleBase.map((row) => row.recipe),
      profile,
      method,
      24,
    ).map((row, index) => [
      row.item.id,
      { rank: row.rank, reasons: row.reasons, index },
    ]),
  );
  const visible = [...visibleBase].sort((a, b) => {
    const prefA = a.recipe.id === selected?.preferred_recipe_id ? 1 : 0,
      prefB = b.recipe.id === selected?.preferred_recipe_id ? 1 : 0;
    if (prefA !== prefB) return prefB - prefA;
    if (a.exact !== b.exact) return Number(b.exact) - Number(a.exact);
    const rankA = personalizedRanks.get(a.recipe.id)?.rank ?? -999,
      rankB = personalizedRanks.get(b.recipe.id)?.rank ?? -999;
    if (rankA !== rankB) return rankB - rankA;
    return a.recipe.title.localeCompare(b.recipe.title);
  });
  const exactRecommendation = visible[0] ?? null;
  const starter = useBrewStarter(method ?? 'v60', Boolean(coffee && method && !recipesBusy && !exactRecommendation && !error), contentLocale(locale));
  const starterStyle = starter.recipe?.discovery?.servingStyle;
  const canUseStarter = serving === 'all' || (serving === 'hot' && (!starterStyle || starterStyle === 'hot')) || (serving === 'cold_or_iced' && ['cold', 'iced'].includes(starterStyle ?? ''));
  const recommended: Candidate | null = exactRecommendation ?? (starter.recipe && canUseStarter ? { recipe: starter.recipe, style: starterStyle ?? null, exact: false, general: true } : null);
  const recommendedReasons = recommended
    ? (personalizedRanks.get(recommended.recipe.id)?.reasons ?? [])
    : [];

  return (
    <ScrollView
      contentContainerStyle={s.page}
      refreshControl={
        <RefreshControl
          refreshing={busy}
          onRefresh={() => setRevision((v) => v + 1)}
          tintColor={colors.teal}
        />
      }
    >
      <View style={s.header}>
        <View style={{ flex: 1 }}>
          <Txt heading style={styles.title}>
            {ar ? 'حضّر قهوتي' : i18nUi('حضّر قهوتي', 'Brew my coffee')}
          </Txt>
          <Txt style={styles.muted}>
            {ar
              ? 'اختر البن وطريقة التحضير.'
              : i18nUi('اختر البن وطريقة التحضير.', 'Choose your coffee and brew method.')}
          </Txt>
        </View>
        <View style={s.headerIcon}>
          <Icon name="play" size={26} color={colors.teal} />
        </View>
      </View>

      <Txt style={s.sectionTitle}>{ar ? '1. البن' : i18nUi('1. البن', '1. Coffee')}</Txt>
      {busy ? <ActivityIndicator color={colors.teal} /> : null}
      {choices.length ? <SelectionMenu label={ar ? 'اختيار البن' : i18nUi('اختيار البن', 'Choose coffee')} value={selected?.id ?? ''} items={choices.flatMap(row => { const item = coffeeFor(row); return item ? [{ id: row.id, name: item.name, note: item.roaster + (row.id.startsWith('catalog:') ? ar ? ' · الكتالوغ' : i18nUi(' · الكتالوغ', ' · Catalog') : ar ? ' · أكياسي' : i18nUi(' · أكياسي', ' · My bags')) }] : []; })} onChange={id => { setSelectedId(id); setMethod(undefined); setMethodTouched(false); setServing('all'); }} /> : <Action title={ar ? 'اكتشف البن' : i18nUi('اكتشف البن', 'Discover coffee')} onPress={browse} />}

      {selected && coffee ? (
        <>
          <View style={s.selectedCard}>
            <View style={s.selectedPhoto}>
              <CoffeePhoto
                uri={coffee.imageUrl}
                uris={coffee.images}
                kind={coffee.imageKind}
              />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Txt style={s.selectedName}>{coffee.name}</Txt>
              <Txt style={styles.muted}>{coffee.roaster}</Txt>
              {selected.last_grind_setting ? (
                <Txt style={s.savedSetting}>
                  {ar ? 'آخر طحنة: ' : i18nUi('آخر طحنة: ', 'Last grind: ')}
                  {selected.last_grind_setting}
                </Txt>
              ) : null}
            </View>
          </View>

          <Txt style={s.sectionTitle}>
            {ar ? '2. طريقة التحضير' : i18nUi('2. طريقة التحضير', '2. Brew method')}
          </Txt>
          <SelectionMenu label={ar ? 'اختيار طريقة التحضير' : i18nUi('اختيار طريقة التحضير', 'Choose brew method')} value={method ?? ''} items={availableMethods.map(id => ({ id, name: methods[locale][id] }))} onChange={id => { if (isMethod(id)) { setRecipePage(0); setMethod(id); setMethodTouched(true); } }} />

          <Txt style={s.sectionTitle}>
            {ar ? '3. التقديم' : i18nUi('3. التقديم', '3. Serving style')}
          </Txt>
          <View style={s.servingRow}>
            {(
              [
                ['all', ar ? 'الكل' : i18nUi('الكل', 'Any')],
                ['hot', ar ? 'حار' : i18nUi('حار', 'Hot')],
                ['cold_or_iced', ar ? 'بارد ومثلّج' : i18nUi('بارد ومثلّج', 'Cold & iced')],
              ] as const
            ).map(([id, label]) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected: serving === id }}
                onPress={() => {
                  setRecipePage(0);
                  setServing(id);
                }}
                style={[s.serving, serving === id && s.servingActive]}
              >
                <Txt
                  style={[s.servingText, serving === id && { color: '#FFF' }]}
                >
                  {label}
                </Txt>
              </Pressable>
            ))}
          </View>

          <Txt style={s.sectionTitle}>
            {ar ? '4. أفضل نقطة بداية' : i18nUi('4. أفضل نقطة بداية', '4. Best starting point')}
          </Txt>
          {recipesBusy || starter.busy ? (
            <ActivityIndicator color={colors.teal} />
          ) : recommended ? (
            <View style={s.recommend}>
              <View style={s.recommendTop}>
                <View style={s.recommendIcon}>
                  <Icon
                    name={recommended.recipe.method}
                    size={25}
                    color={colors.teal}
                  />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Txt style={s.recommendTitle}>{recommended.recipe.title}</Txt>
                  <Txt style={styles.muted}>
                    {methods[locale][recommended.recipe.method]}
                    {recommended.general ? ar ? ' · وصفة عامة، اضبطها حسب بنّك' : i18nUi(' · وصفة عامة، اضبطها حسب بنّك', ' · General guide; adjust for your coffee') : ''}
                    {recommended.recipe.id === selected.preferred_recipe_id
                      ? ar
                        ? ' · أفضل وصفة محفوظة'
                        : i18nUi(' · أفضل وصفة محفوظة', ' · Saved best recipe')
                      : recommended.exact
                        ? ar
                          ? ' · مطابقة لهذا المنتج'
                          : i18nUi(' · مطابقة لهذا المنتج', ' · Exact product match')
                        : recommendedReasons.includes('exactEquipment')
                          ? ar
                            ? ' · مطابقة لمعداتك'
                            : i18nUi(' · مطابقة لمعداتك', ' · Matches your equipment')
                          : recommendedReasons.includes('gearMethod')
                            ? ar
                              ? ' · مناسبة لطريقتك'
                              : i18nUi(' · مناسبة لطريقتك', ' · Fits your brew gear')
                            : ''}
                  </Txt>
                </View>
              </View>
              <View testID="bag-brew-facts" style={s.metrics}>
                {recipeQuickFacts(recommended.recipe, ar).map((fact) => (
                  <Metric
                    key={fact.key}
                    label={fact.label}
                    value={fact.value}
                  />
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => openRecipe(recommended.recipe)}
                style={s.primary}
              >
                <Txt style={s.primaryText}>
                  {ar ? 'ابدأ بهذه الوصفة' : i18nUi('ابدأ بهذه الوصفة', 'Start this recipe')}
                </Txt>
                <Icon name="play" size={17} color="#FFF" />
              </Pressable>
            </View>
          ) : method === 'xbloom' && coffee ? (
            <CoffeeXBloomFallback key={JSON.stringify([coffee.id, serving])} coffee={coffee} coffees={coffees} serving={serving} openRecipe={openRecipe} />
          ) : (
            <View style={s.empty}>
              <Txt style={s.emptyTitle}>
                {ar
                  ? 'لم نجد وصفة مطابقة لهذه الشروط'
                  : i18nUi('لم نجد وصفة مطابقة لهذه الشروط', 'No exact recipe matches these choices')}
              </Txt>
              <Txt style={styles.muted}>
                {ar
                  ? 'جرّب طريقة أخرى أو اكتشف الوصفات.'
                  : i18nUi('جرّب طريقة أخرى أو اكتشف الوصفات.', 'Try another method or explore recipes.')}
              </Txt>
            </View>
          )}

          {visible.length > 1 ? (
            <View style={s.more}>
              <Txt style={s.sectionTitle}>
                {ar ? 'بدائل مناسبة' : i18nUi('بدائل مناسبة', 'Other matching recipes')}
              </Txt>
              {visible.slice(1).map((row) => (
                <Pressable
                  key={row.recipe.id}
                  accessibilityRole="button"
                  accessibilityLabel={row.recipe.title}
                  onPress={() => openRecipe(row.recipe)}
                  style={s.recipeRow}
                >
                  <Icon
                    name={row.recipe.method}
                    size={20}
                    color={colors.copper}
                  />
                  <View style={{ flex: 1 }}>
                    <Txt numberOfLines={2} style={s.recipeTitle}>
                      {row.recipe.title}
                    </Txt>
                    <Txt style={styles.muted}>
                      {methods[locale][row.recipe.method]}
                    </Txt>
                  </View>
                  <Icon name="arrow" size={17} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {moreRecipes ? (
            <Action
              title={
                ar ? 'المزيد من الوصفات المطابقة' : i18nUi('المزيد من الوصفات المطابقة', 'More matching recipes')
              }
              onPress={() => setRecipePage((p) => p + 1)}
              disabled={recipesBusy}
            />
          ) : null}
        </>
      ) : null}
      {error ? (
        <View style={{ gap: 8 }}>
          <Txt style={styles.warning}>{error}</Txt>
          <Action
            title={ar ? 'إعادة المحاولة' : i18nUi('إعادة المحاولة', 'Try again')}
            onPress={() => setRevision((v) => v + 1)}
            disabled={busy || recipesBusy}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.metric}>
      <Txt style={s.metricValue}>{value}</Txt>
      <Txt style={s.metricLabel}>{label}</Txt>
    </View>
  );
}

const s = StyleSheet.create({
  page: {
    width: '100%',
    maxWidth: 920,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 30,
    gap: 16,
  },
  center: {
    flex: 1,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#E7F2F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { fontSize: 16, lineHeight: 23, fontWeight: '800' },
  bags: { gap: 9, paddingBottom: 2 },
  bagCard: {
    width: 132,
    minHeight: 172,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    padding: 9,
    gap: 7,
  },
  bagCardActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  bagPhoto: { height: 92, borderRadius: 12, overflow: 'hidden' },
  bagName: { fontSize: 12, lineHeight: 18, fontWeight: '800' },
  bagMeta: { fontSize: 10, lineHeight: 15, color: colors.muted },
  selectedCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: '#F4EADD',
    borderRadius: 18,
    padding: 12,
  },
  selectedPhoto: {
    width: 72,
    height: 82,
    borderRadius: 13,
    overflow: 'hidden',
  },
  selectedName: { fontSize: 17, lineHeight: 24, fontWeight: '800' },
  savedSetting: {
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '800',
    color: colors.teal,
  },
  servingRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  serving: {
    minHeight: 42,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  servingActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  servingText: { fontSize: 12, lineHeight: 18, fontWeight: '800' },
  recommend: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: '#D8C7B3',
    borderRadius: 21,
    padding: 15,
    gap: 13,
  },
  recommendTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  recommendIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#EAF5F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendTitle: { fontSize: 17, lineHeight: 24, fontWeight: '800' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: {
    width: '48%',
    backgroundColor: '#F8F2E9',
    borderRadius: 12,
    padding: 9,
  },
  metricValue: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '800',
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  metricLabel: { fontSize: 10, lineHeight: 15, color: colors.muted },
  primary: {
    minHeight: 50,
    borderRadius: 15,
    backgroundColor: colors.teal,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: {
    color: '#FFF',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '800',
  },
  secondary: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#FFF9F0',
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '800',
    color: colors.brown,
  },
  more: { gap: 9 },
  recipeRow: {
    minHeight: 58,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    padding: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  recipeTitle: { fontSize: 13, lineHeight: 20, fontWeight: '800' },
  empty: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 18,
    gap: 7,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    lineHeight: 23,
    fontWeight: '800',
    textAlign: 'center',
  },
});
