import { SearchScopePicker, type OpenSearchScope } from './SearchScopePicker';
import { Rise, SearchSkeleton } from './BrewMotion';
import { BrewLoader } from './BrewLoader';
import { flavorMotif, flavorShowMs, holdSince, namesEspresso } from './flavorMotif';
import { useReducedMotion } from './Motion';
import { useLabels } from './ui';
import { contentLocale } from './localeText';
import { catalogName } from './localizedContent';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from './native';
import { publicSupabase as supabase } from './client';
import {
  mapRecipe,
  RECIPE_FIELDS,
  type RecipeItem,
  type CoffeeItem,
  type RecipeRow,
} from './data';
import { MethodPicker, coffeeStyles } from './CoffeeScreens';
import { ServingIcon } from './ServingIcon';
import { RecipeVisual } from './RecipeVisual';
import { MethodGuide } from './MethodGuide';
import { recipeTitle, shortRecipeTitle } from './manualBrew';
import { recipeQuickFacts } from './recipeQuickFacts';
import { Action, Field, Icon, Language, Txt, colors, styles } from './ui';
import { RecipeFilterPicker, pickerLabel, type PickerField } from './RecipeFilterPicker';
import { flavorDisplay } from './sensory';
import { normalizeSearch } from './core/deepSearch';
import { FlavorIcon, FlavorNotes } from './SensoryProfile';
import {
  emptyRecipeFilters,
  readRecipeDiscovery,
  recipeFilterCount,
  restoreRecipeFilters,
  recipeCatalogPage,
  recipeMethodCounts,
  recipeCriterionLabel,
  RECIPE_DISCOVERY_FIELDS,
  RECIPE_PAGE_SIZE,
  type RecipeDiscovery,
  type RecipeDiscoveryFilters,
  type RecipeDiscoveryRow,
  type RecipeNearMatch,
} from './recipeDiscovery';
import { methods } from './copy';
import { FLAVORS, type Method } from './core/engine';
import { XBloomPlanner, type XBloomSeed } from './XBloomPlanner';
import { ScanCoffeeButton } from './CoffeeLabelScanner';
type DiscoveredRecipe = RecipeItem & { discovery: RecipeDiscovery; nearMatch?: RecipeNearMatch };
const flavorLabels = {
  chocolate: ['شوكولاتة', 'Chocolate'],
  nutty: ['مكسرات', 'Nutty'],
  fruity: ['فواكه', 'Fruity'],
  citrus: ['حمضيات', 'Citrus'],
  floral: ['زهور', 'Floral'],
  caramel: ['كراميل', 'Caramel'],
  spice: ['توابل', 'Spice'],
} as const;
const quickNotes = ['jasmine', 'honey', 'peach', 'strawberry', 'blueberry', 'cherry', 'orange', 'lemon', 'almond', 'hazelnut', 'vanilla', 'cinnamon'] as const;
const splitNotes = (notes: string) => notes.split(/[,،;؛]/).map(n => n.trim()).filter(Boolean);
export type RecipeCatalogState = {
  search: string;
  method?: Method;
  filters: RecipeDiscoveryFilters;
  draftFilters: RecipeDiscoveryFilters;
};
export function RecipeCatalog({
  open,
  method: initialMethod,
  header,
  intro,
  locked = false,
  coffee,
  scanCoffees = [],
  backToCoffee,
  universal = false,
  searchResults,
  onScopeChange,
  initialState,
  remember,
}: {
  open: (r: RecipeItem) => void;
  method?: Method;
  header?: ReactNode;
  intro?: ReactNode;
  locked?: boolean;
  coffee?: CoffeeItem;
  scanCoffees?: CoffeeItem[];
  backToCoffee?: () => void;
  universal?: boolean;
  searchResults?: (query: string, recipesEmpty: boolean) => ReactNode;
  onScopeChange?: OpenSearchScope;
  initialState?: RecipeCatalogState;
  remember?: (state: RecipeCatalogState) => void;
}) {
  const i18nUi = useLabels();
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const isXBloomHub = locked && initialMethod === 'xbloom';
  const { width } = useWindowDimensions();
  const [method, setMethod] = useState<Method | undefined>(locked ? initialMethod : initialState?.method ?? initialMethod);
  const pageSize = method === 'xbloom' ? 12 : RECIPE_PAGE_SIZE;
  const [search, setSearch] = useState(initialState?.search ?? '');
  const [debounced, setDebounced] = useState(initialState?.search ?? '');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<DiscoveredRecipe[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const [libraryTotal, setLibraryTotal] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLibraryTotal(null);
    if (method === 'xbloom' && supabase) void supabase.from('recipes').select('id', { count: 'exact', head: true }).eq('visibility', 'public').eq('brew_method', 'xbloom').abortSignal(controller.signal).then(({ count, error }) => { if (!controller.signal.aborted && !error) setLibraryTotal(count); });
    return () => controller.abort();
  }, [method]);
  const [more, setMore] = useState(false);
  const [nearMatches, setNearMatches] = useState(false);
  const nearMode = useRef(false);
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState(() => restoreRecipeFilters(initialState?.filters));
  const [draftFilters, setDraftFilters] = useState(() => restoreRecipeFilters(initialState?.draftFilters));
  useEffect(() => { remember?.({ search, method, filters, draftFilters }); }, [search, method, filters, draftFilters, remember]);
  const [picker, setPicker] = useState<{ field: PickerField; title: string } | null>(null);
  const selectedNotes = splitNotes(draftFilters.flavorNote);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [xbloomSeed, setXbloomSeed] = useState<XBloomSeed>();
  const listRef = useRef<FlatList<DiscoveredRecipe>>(null);
  const reducedMotion = useReducedMotion();
  const requestGeneration = useRef(0);
  const filterCount = recipeFilterCount(filters);
  const hasSearch = Boolean(
    search.trim() ||
    filterCount ||
    (!locked && method),
  );
  // An empty method tab says where the same search does have recipes.
  const [elsewhere, setElsewhere] = useState<{ method: Method; count: number }[]>([]);
  const emptyHere = !busy && !error && rows.length === 0 && search === debounced;
  useEffect(() => {
    setElsewhere([]);
    if (!emptyHere || !method || locked || coffee || !supabase || !(debounced.trim() || filterCount)) return;
    const controller = new AbortController();
    void recipeMethodCounts(supabase, { query: debounced, method: undefined, filters }, controller.signal)
      .then(counts => { if (!controller.signal.aborted) setElsewhere(counts.filter(c => c.method !== method)); })
      .catch(() => {});
    return () => controller.abort();
  }, [emptyHere, method, locked, coffee, debounced, filters, filterCount]);
  const invalidate = () => {
    requestGeneration.current += 1;
    setPage(0);
    setMore(false);
    setRevision((value) => value + 1);
  };
  const resetSearch = () => {
    invalidate();
    setSearch('');
    setDebounced('');
    setFilters(emptyRecipeFilters());
    setDraftFilters(emptyRecipeFilters());
    if (!locked) setMethod(undefined);
  };
  useEffect(() => {
    if (search === debounced) return;
    const t = setTimeout(() => {
      setDebounced(search);
      setPage(0);
    }, 320);
    return () => clearTimeout(t);
  }, [search, debounced]);
  useEffect(() => {
    let active = true;
    const generation = ++requestGeneration.current;
    const controller = new AbortController();
    const current = () => active && generation === requestGeneration.current;
    const cancel = () => {
      active = false;
      controller.abort();
    };
    setBusy(true);
    setError(false);
    if (page === 0) {
      setRows([]);
      setTotal(null);
      setMore(false);
      setNearMatches(false);
      nearMode.current = false;
    }
    // Editing invalidates an old request immediately; only settled search text
    // starts another request. The optional filter panel applies one draft at once.
    if (search !== debounced) return cancel;
    if (!supabase) {
      setError(true);
      setBusy(false);
      return cancel;
    }
    const query = recipeCatalogPage(
      supabase,
      { query: debounced, method, filters, coffee },
      page,
      `${RECIPE_FIELDS},${RECIPE_DISCOVERY_FIELDS}`,
      controller.signal,
      pageSize,
      page > 0 && nearMode.current,
    );
    const started = Date.now();
    void (async () => {
      try {
        const result = await query;
        if (!current()) return;
        // A search by tasting note plays its animation through once.
        if (page === 0 && !reducedMotion) { await holdSince(started, flavorShowMs(debounced)); if (!current()) return; }
        if (result.error) {
          setError(true);
          return;
        }
        const mapped = (
          (result.data ?? []) as unknown as (RecipeRow & RecipeDiscoveryRow)[]
        ).flatMap((r) => {
          const item = mapRecipe(r, locale);
          return item
            ? [{ ...item, discovery: readRecipeDiscovery(r, contentLocale(locale)), nearMatch: result.matches[r.id] }]
            : [];
        });
        setRows((previous) =>
          page === 0
            ? mapped
            : [
                ...new Map(
                  [...previous, ...mapped].map((r) => [r.id, r]),
                ).values(),
              ],
        );
        nearMode.current = result.near;
        setNearMatches(result.near);
        setTotal(result.count);
        setMore(
          result.count != null
            ? (page + 1) * pageSize < result.count
            : (result.data?.length ?? 0) === pageSize,
        );
      } catch {
        if (current()) setError(true);
      } finally {
        if (current()) setBusy(false);
      }
    })();
    return cancel;
  }, [
    locale,
    coffee?.id,
    coffee?.kind,
    method,
    search,
    debounced,
    filters,
    page,
    revision,
    pageSize,
  ]);
  const columns = width >= 850 ? (isXBloomHub ? 3 : 4) : width >= 600 ? 3 : 2;
  const cardWidth = (Math.min(width, 1120) - 36 - (columns - 1) * 12) / columns;
  return (
    <>
      <FlatList
        ref={listRef}
        testID={initialMethod === 'xbloom' ? 'xbloom-scroll' : 'recipe-catalog'}
        key={columns}
        numColumns={columns}
        data={rows}
        initialNumToRender={pageSize}
        keyExtractor={(r) => r.id}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={[coffeeStyles.page, { gap: 12 }]}
        keyboardShouldPersistTaps="handled"
        refreshing={busy && page === 0}
        onRefresh={() => {
          setPage(0);
          setRevision((v) => v + 1);
        }}
        ListHeaderComponent={
          <View style={{ gap: width < 600 ? 10 : isXBloomHub ? 12 : 16, marginBottom: 8 }}>
            {intro ? <View style={{ marginHorizontal: -18, marginTop: -12 }}>{intro}</View> : null}
            {header}
            {coffee ? (
              <View
                testID="recipe-coffee-context"
                style={[styles.card, { backgroundColor: '#EDF5F1', gap: 6 }]}
              >
                <Txt style={{ fontWeight: '700', color: colors.teal }}>
                  {coffee.name}
                </Txt>
                <Txt style={styles.muted}>
                  {ar
                    ? 'الوصفات مرتبطة بهذا البن. تغيير الفلاتر يبقي نفس البن محددًا.'
                    : i18nUi('الوصفات مرتبطة بهذا البن. تغيير الفلاتر يبقي نفس البن محددًا.', 'Recipes are linked to this coffee. Changing filters keeps this coffee selected.')}
                </Txt>
                {backToCoffee ? (
                  <Action
                    title={ar ? 'رجوع إلى البن' : i18nUi('رجوع إلى البن', 'Back to coffee')}
                    onPress={backToCoffee}
                  />
                ) : null}
              </View>
            ) : null}
            <View
              style={{
                flexDirection: ar ? 'row-reverse' : 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <Txt heading style={[styles.title, { flex: 1 }, width < 600 && { fontSize: 26, lineHeight: 34 }]}>
                {universal
                  ? ar
                    ? 'ابحث عن كوبك القادم'
                    : i18nUi('ابحث عن كوبك القادم', 'Find your next cup')
                  : initialMethod === 'xbloom'
                    ? ar
                      ? 'وصفات xBloom'
                      : i18nUi('وصفات xBloom', 'xBloom recipes')
                    : ar
                      ? 'مكتبة الوصفات'
                      : i18nUi('مكتبة الوصفات', 'Recipe library')}
              </Txt>
              {!universal && total !== null ? (
                <View style={[catalogStyles.count, width < 600 && { flexDirection: ar ? 'row-reverse' : 'row', gap: 4, paddingHorizontal: 9, paddingVertical: 4 }]}>
                  <Txt
                    style={{
                      color: colors.teal,
                      fontSize: 14,
                      lineHeight: 22,
                      fontWeight: '800',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {total.toLocaleString('en-US')}
                  </Txt>
                  <Txt style={{ fontSize: 10, color: colors.muted }}>
                    {search.trim() || filterCount ? i18nUi('نتيجة', 'matches') : i18nUi('وصفة', 'recipes')}
                  </Txt>
                </View>
              ) : null}
            </View>
            {!universal && isXBloomHub ? <Txt style={styles.muted}>
              {i18nUi('طحنة، حرارة وصبات — كل إعدادات كوبك في مكان واحد.', 'Grind, temperature and pours, all ready to explore.')}
            </Txt> : null}
            <View
              style={{
                flexDirection: ar ? 'row-reverse' : 'row',
                gap: 10,
                alignItems: 'flex-end',
              }}
            >
              <View style={{ flex: 1 }}>
                <Field
                  label={
                    universal
                      ? ar
                        ? 'البحث الشامل'
                        : i18nUi('البحث الشامل', 'Search everything')
                      : ar
                        ? 'ابحث عن وصفة'
                        : i18nUi('ابحث عن وصفة', 'Find a recipe')
                  }
                  value={search}
                  maxLength={160}
                  onChangeText={(value) => {
                    invalidate();
                    setSearch(value);
                  }}
                  placeholder={
                    ar
                      ? 'وصفة، نكهة، صانع، بلد أو محمصة…'
                      : i18nUi('وصفة، نكهة، صانع، بلد أو محمصة…', 'Recipe, flavor, creator, country or roaster…')
                  }
                />
              </View>
              {!universal ? <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  ar
                    ? `تصفية الوصفات${filterCount ? `، ${filterCount} مفعلة` : ''}`
                    : i18nUi(`تصفية الوصفات${filterCount ? `، ${filterCount} مفعلة` : ''}`, `Filter recipes${filterCount ? `, ${filterCount} active` : ''}`)
                }
                onPress={() => {
                  setDraftFilters({ ...filters });
                  setPicker(null);
                  setFiltersOpen(true);
                }}
                style={[
                  styles.button,
                  styles.selected,
                  {
                    flexDirection: ar ? 'row-reverse' : 'row',
                    gap: 8,
                    paddingVertical: 8,
                  },
                ]}
              >
                <Icon name="gear" size={18} color="#FFF" />
                <Txt style={{ fontWeight: '700', fontSize: 14, color: '#FFF' }}>
                  {ar ? 'تصفية' : i18nUi('تصفية', 'Filters')}
                </Txt>
                {filterCount > 0 ? (
                  <View
                    style={{
                      backgroundColor: '#FFF',
                      borderRadius: 20,
                      minWidth: 23,
                      paddingHorizontal: 6,
                    }}
                  >
                    <Txt
                      style={{
                        color: colors.teal, fontWeight: '700',
                        textAlign: 'center',
                        fontSize: 12,
                      }}
                    >
                      {filterCount}
                    </Txt>
                  </View>
                ) : null}
              </Pressable> : null}
            </View>
            {!coffee && !locked && onScopeChange ? (
              <SearchScopePicker value={universal ? 'search' : 'recipes'} onChange={scope => onScopeChange(scope, search)} />
            ) : null}
            {searchResults?.(search, !busy && !error && search === debounced && rows.length === 0)}
            {universal && rows.length > 0 && search === debounced ? (
              <Txt heading style={styles.subtitle}>{i18nUi('الوصفات المطابقة', 'Matching recipes')}</Txt>
            ) : null}
            {!universal ? <>
              {method === 'xbloom' && libraryTotal !== null ? <Txt style={styles.muted}>{i18nUi('إجمالي وصفات xBloom: ', 'All xBloom recipes: ') + libraryTotal.toLocaleString('en-US') + (filters.servingStyle === 'cold_or_iced' ? i18nUi(' · المعروض: البارد والمثلج', ' · Showing cold & iced') : filters.servingStyle === 'hot' ? i18nUi(' · المعروض: الساخن', ' · Showing hot') : '')}</Txt> : null}
              {method === 'xbloom' || (!method && !locked && !coffee) ? <XBloomPlanner openRecipe={open} coffees={scanCoffees} seed={xbloomSeed} /> : null}
              {!coffee && method !== 'xbloom' ? <ScanCoffeeButton openRecipe={open} method={method} coffees={scanCoffees} /> : null}
              {!locked ? (
                <MethodPicker
                  value={method}
                  onChange={(v) => {
                    invalidate();
                    setMethod(v);
                  }}
                />
              ) : null}
              <MethodGuide key={method ?? 'all'} method={method} />
              <View
                testID="quick-serving-filters"
                style={{
                  flexDirection: ar ? 'row-reverse' : 'row',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                {(
                  [
                    ['', ar ? 'الكل' : i18nUi('الكل', 'All')],
                    ['hot', ar ? 'حار' : i18nUi('حار', 'Hot')],
                    ['cold_or_iced', ar ? 'بارد ومثلّج' : i18nUi('بارد ومثلّج', 'Cold & iced')],
                  ] as const
                ).map(([id, label]) => (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityLabel={
                      ar ? `تقديم: ${label}` : i18nUi(`تقديم: ${label}`, `Serving: ${label}`)
                    }
                    accessibilityState={{ selected: filters.servingStyle === id }}
                    onPress={() => {
                      invalidate();
                      setFilters((value) => ({ ...value, servingStyle: id }));
                    }}
                    style={[
                      catalogStyles.chip,
                      filters.servingStyle === id && catalogStyles.chipSelected,
                    ]}
                  >
                    <Txt
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color:
                          filters.servingStyle === id ? '#FFF' : colors.brown,
                      }}
                    >
                      {label}
                    </Txt>
                  </Pressable>
                ))}
              </View>
            </> : null}
            {filterCount > 0 ? <View testID="recipe-active-filters" style={{ flexDirection: ar ? 'row-reverse' : 'row',flexWrap:'wrap',gap:6 }}>
              {Object.entries(restoreRecipeFilters(filters)).filter(([,value])=>value.trim()).map(([field,value])=>{
                const title = recipeCriterionLabel({field:field as keyof RecipeDiscoveryFilters,value},ar);
                return <Pressable key={field} accessibilityRole="button" accessibilityLabel={(ar?'إزالة ':i18nUi('إزالة ', 'Remove '))+title}
                  onPress={()=>{invalidate();setFilters(previous=>({...previous,[field]:''}));setDraftFilters(previous=>({...previous,[field]:''}));}}
                  style={{maxWidth:'100%',flexDirection:ar?'row-reverse':'row',alignItems:'center',gap:6,paddingHorizontal:10,minHeight:44,borderRadius:14,borderWidth:1,borderColor:colors.line,backgroundColor:colors.paper}}>
                  <Txt style={{fontSize:12,flexShrink:1}}>{title}</Txt><Txt style={{fontSize:18,color:colors.teal}}>×</Txt>
                </Pressable>;
              })}
            </View> : null}
            {hasSearch || filterCount > 0 ? (
              <View
                style={{
                  flexDirection: ar ? 'row-reverse' : 'row',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                {hasSearch ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      ar ? 'مسح البحث والتصفية' : i18nUi('مسح البحث والتصفية', 'Clear search and filters')
                    }
                    onPress={resetSearch}
                    style={{
                      minHeight: 44,
                      justifyContent: 'center',
                      paddingHorizontal: 4,
                    }}
                  >
                    <Txt
                      style={{
                        color: colors.brown,
                        fontSize: 13,
                        textDecorationLine: 'underline',
                      }}
                    >
                      {ar ? 'مسح الكل' : i18nUi('مسح الكل', 'Clear all')}
                    </Txt>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {error && rows.length === 0 ? (
              <View style={styles.card}>
                <Txt style={styles.error}>
                  {ar ? 'تعذّر تحميل الوصفات.' : i18nUi('تعذّر تحميل الوصفات.', 'Could not load recipes.')}
                </Txt>
                <Action
                  title={ar ? 'حاول مرة أخرى' : i18nUi('حاول مرة أخرى', 'Try again')}
                  onPress={() => setRevision((v) => v + 1)}
                />
              </View>
            ) : null}
            {nearMatches && rows.length > 0 ? <View testID="recipe-near-matches" style={[styles.card,{backgroundColor:'#EDF5F1',gap:6}]}>
              <Txt heading style={styles.subtitle}>{ar?'أقرب الوصفات لبحثك':i18nUi('أقرب الوصفات لبحثك', 'Closest recipes to your search')}</Txt>
              <Txt style={styles.muted}>{ar?'لا توجد وصفة تحتوي كل ما كتبته، فهذه الأكثر تطابقًا. ستجد تحت كل وصفة ما طابق منها.':i18nUi('لا توجد وصفة تحتوي كل ما كتبته، فهذه الأكثر تطابقًا. ستجد تحت كل وصفة ما طابق منها.', 'No recipe has everything you typed, so these match the most. Each recipe shows what matched.')}</Txt>
            </View> : null}
          </View>
        }
        ListEmptyComponent={
          busy ? (
            flavorMotif(debounced) || namesEspresso(debounced) || (method === 'espresso' && debounced.trim()) ? <BrewLoader testID="recipe-flavor-search" flavor={debounced} method={method}
              steps={flavorMotif(debounced) ? [ar ? 'نرتّب أقرب الوصفات…' : i18nUi('نرتّب أقرب الوصفات…', 'Sorting the closest recipes…')]
                : [ar ? 'نبحث في وصفات الإسبريسو…' : i18nUi('نبحث في وصفات الإسبريسو…', 'Searching espresso recipes…'), ar ? 'نرتّب أقرب الوصفات…' : i18nUi('نرتّب أقرب الوصفات…', 'Sorting the closest recipes…')]} />
              : <SearchSkeleton rtl={ar} label={ar ? 'جارٍ البحث عن الوصفات…' : i18nUi('جارٍ البحث عن الوصفات…', 'Searching recipes…')} />
          ) : !error && !universal ? (
            <View style={[styles.card, { padding: 22, gap: 12 }]}>
              <Txt heading style={{ fontWeight: '700' }}>
                {ar ? 'لا توجد نتائج مطابقة.' : i18nUi('لا توجد نتائج مطابقة.', 'No matching recipes.')}
              </Txt>
              <Txt style={styles.muted}>
                {ar
                  ? 'جرّب كلمة أخرى أو قلّل شروط البحث. المعلومات غير المذكورة في المصدر لا تدخل ضمن النتائج المصفّاة.'
                  : i18nUi('جرّب كلمة أخرى أو قلّل شروط البحث. المعلومات غير المذكورة في المصدر لا تدخل ضمن النتائج المصفّاة.', 'Try another term or fewer filters. Recipes without the requested source information do not match that filter.')}
              </Txt>
              {elsewhere.length ? (
                <View testID="recipe-other-methods" style={{ gap: 8 }}>
                  <Txt style={{ fontWeight: '700' }}>{i18nUi('لقينا وصفات لبحثك في طرق تحضير أخرى:', 'Your search has recipes in other brew methods:')}</Txt>
                  <View style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
                    {elsewhere.map(({ method: other, count }) => (
                      <Pressable key={other} accessibilityRole="button"
                        accessibilityLabel={methods[locale][other] + ' ' + count}
                        onPress={() => { invalidate(); setMethod(other); }}
                        style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.teal, backgroundColor: '#E6F1EE', flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }}>
                        <Txt style={{ color: colors.teal, fontWeight: '700' }}>{methods[locale][other]}</Txt>
                        <Txt style={{ color: colors.teal }}>{count.toLocaleString('en-US')}</Txt>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
              {search.trim() && !coffee && (method === 'xbloom' || (!method && !locked)) ? (
                <Action
                  variant="primary"
                  title={i18nUi('اصنع وصفة xBloom لـ«', 'Make an xBloom recipe for “') + search.trim().slice(0, 40) + i18nUi('»', '”')}
                  onPress={() => {
                    // No published recipe matched: hand the coffee to the generator, which always returns one.
                    setXbloomSeed({ coffee: search.trim(), serving: filters.servingStyle === 'cold_or_iced' ? 'cold_or_iced' : 'hot', nonce: Date.now() });
                    listRef.current?.scrollToOffset({ offset: 0, animated: true });
                  }}
                />
              ) : null}
              {hasSearch ? (
                <Action
                  title={ar ? 'مسح البحث والتصفية' : i18nUi('مسح البحث والتصفية', 'Clear search and filters')}
                  onPress={resetSearch}
                />
              ) : null}
            </View>
          ) : null
        }
        ListFooterComponent={
          <View style={{ marginTop: 8, gap: 12 }}>
            {error && rows.length > 0 ? (
              <View style={styles.card}>
                <Txt style={styles.error}>
                  {ar ? 'تعذّر تحميل الوصفات.' : i18nUi('تعذّر تحميل الوصفات.', 'Could not load recipes.')}
                </Txt>
                <Action
                  title={ar ? 'حاول مرة أخرى' : i18nUi('حاول مرة أخرى', 'Try again')}
                  onPress={() => setRevision((v) => v + 1)}
                />
              </View>
            ) : null}
            {more ? (
              <Action
                title={
                  i18nUi(busy
                      ? 'جارٍ التحميل…'
                      : 'المزيد من الوصفات', busy
                      ? 'Loading…'
                      : 'More recipes')
                }
                onPress={() => setPage((p) => p + 1)}
                disabled={busy || error}
                selected
              />
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <Rise index={index}><Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title}
            onPress={() => open(item)}
            style={[
              styles.card,
              {
                width: cardWidth,
                borderRadius: 20,
                padding: 0,
                overflow: 'hidden',
                marginBottom: 0,
              },
            ]}
          >
            <View
              style={{
                height: isXBloomHub ? Math.min(200, cardWidth * 0.75) : 145,
              }}
            >
              <RecipeVisual recipe={item} />
              {item.discovery.servingStyle ? (
                <View
                  testID="recipe-serving-icon"
                  accessibilityRole="image"
                  accessibilityLabel={item.discovery.servingStyle === 'hot' ? (ar ? 'ساخن' : i18nUi('ساخن', 'Hot')) : item.discovery.servingStyle === 'iced' ? (ar ? 'مثلّج' : i18nUi('مثلّج', 'Iced')) : (ar ? 'بارد' : i18nUi('بارد', 'Cold'))}
                  style={{
                    position: 'absolute',
                    top: 10,
                    left: ar ? 10 : undefined,
                    right: ar ? undefined : 10,
                    backgroundColor: colors.paper,
                    borderRadius: 99,
                    paddingHorizontal: 7,
                    paddingVertical: 5,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <ServingIcon style={item.discovery.servingStyle as 'hot' | 'iced' | 'cold'} />
                  {item.discovery.servingStyleInferred ? <Txt style={{ fontSize: 10 }}>{ar ? 'مقترح' : i18nUi('مقترح', 'Suggested')}</Txt> : null}
                </View>
              ) : null}
            </View>
            <View style={{ padding: width < 400 ? 10 : 15, gap: 10, flex: 1 }}>
              <View
                style={[
                  catalogStyles.cardTop,
                  ar && { flexDirection: 'row-reverse' },
                ]}
              >
                <Txt
                  style={{
                    fontSize: 11,
                    lineHeight: 17,
                    color: colors.teal,
                    fontWeight: '700',
                  }}
                >
                  {item.method === 'xbloom'
                    ? item.sourceBrew.model ||
                      item.xBloom?.deviceModel ||
                      'xBloom'
                    : methods[locale][item.method]}
                </Txt>
                <Txt
                  style={{ fontSize: 10, lineHeight: 17, color: colors.muted }}
                >
                  {[
                    'official_manufacturer',
                    'official_roaster',
                    'verified_barista',
                  ].includes(item.recipeType)
                    ? ar
                      ? 'رسمي'
                      : i18nUi('رسمي', 'Official')
                    : ar
                      ? 'مجتمعي'
                      : i18nUi('مجتمعي', 'Community')}
                </Txt>
              </View>
              <Txt
                numberOfLines={3}
                style={{
                  fontSize: width < 400 ? 14 : 17,
                  fontWeight: '700',
                  lineHeight: width < 400 ? 21 : 26,
                  minHeight: width < 400 ? 42 : 52,
                }}
              >
                {recipeTitle(shortRecipeTitle(item.title, item.author), ar)}
              </Txt>
              <View testID="recipe-card-facts" style={catalogStyles.facts}>
                {recipeQuickFacts(item, ar).map((fact) => (
                  <View key={fact.key} style={catalogStyles.fact}>
                    <View
                      style={[
                        catalogStyles.factLabel,
                        ar && { flexDirection: 'row-reverse' },
                      ]}
                    >
                      <Icon name={fact.icon} size={12} color={colors.muted} />
                      <Txt
                        style={{
                          fontSize: 10,
                          lineHeight: 16,
                          color: colors.muted,
                        }}
                      >
                        {fact.label}
                      </Txt>
                    </View>
                    <Txt
                      numberOfLines={2}
                      style={{
                        fontSize: width < 400 ? 12 : 14,
                        lineHeight: 21,
                        fontWeight: '700',
                        writingDirection: /^\d/.test(fact.value)
                          ? 'ltr'
                          : undefined,
                      }}
                    >
                      {fact.value}
                    </Txt>
                  </View>
                ))}
              </View>
              <Txt
                numberOfLines={1}
                style={[styles.muted, { fontSize: 11, lineHeight: 18 }]}
              >
                {item.discovery.creatorName ||
                  item.author ||
                  catalogName(item.sources[0]?.name, locale) ||
                  ''}
              </Txt>
              <FlavorNotes notes={item.discovery.flavorNotes} compact max={2} />
              {item.nearMatch ? <View testID="recipe-near-match-reasons" style={{gap:4}}>
                <Txt style={{fontSize:11,lineHeight:18,color:colors.teal}}>{ar?'يطابق: ':i18nUi('يطابق: ', 'Matches: ')}{item.nearMatch.matched.map(c=>recipeCriterionLabel(c,ar)).join(ar?'، ':'; ')}</Txt>
                <Txt style={{fontSize:11,lineHeight:18,color:colors.muted}}>{ar?'لم يطابق أو غير موثق: ':i18nUi('لم يطابق أو غير موثق: ', 'Unmatched or undocumented: ')}{item.nearMatch.missing.map(c=>recipeCriterionLabel(c,ar)).join(ar?'، ':'; ')}</Txt>
              </View> : null}
              <View
                style={[
                  catalogStyles.cardFooter,
                  ar && { flexDirection: 'row-reverse' },
                ]}
              >
                <Txt
                  style={{
                    fontSize: 11,
                    lineHeight: 18,
                    fontWeight: '700',
                    color: colors.teal,
                  }}
                >
                  {ar ? 'تفاصيل التحضير' : i18nUi('تفاصيل التحضير', 'View brew settings')}
                </Txt>
                <Icon name="arrow" size={15} color={colors.teal} />
              </View>
            </View>
          </Pressable></Rise>
        )}
      />
      <Modal
        visible={filtersOpen}
        transparent
        animationType="slide"
        onRequestClose={() => picker ? setPicker(null) : setFiltersOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{
            flex: 1,
            backgroundColor: '#201A1570',
            alignItems: 'center',
            justifyContent: width >= 700 ? 'center' : 'flex-end',
            paddingTop: 30,
            paddingHorizontal: width >= 700 ? 24 : 0,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? 'إغلاق التصفية' : i18nUi('إغلاق التصفية', 'Close filters')}
            onPress={() => setFiltersOpen(false)}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
            }}
          />
          <View
            testID="recipe-discovery-filters"
            accessibilityViewIsModal
            style={{
              width: '100%',
              maxWidth: 760,
              maxHeight: '92%',
              backgroundColor: colors.paper,
              borderTopLeftRadius: 26,
              borderTopRightRadius: 26,
              borderBottomLeftRadius: width >= 700 ? 26 : 0,
              borderBottomRightRadius: width >= 700 ? 26 : 0,
              overflow: 'hidden',
            }}
          >
            {picker ? <RecipeFilterPicker key={picker.field} field={picker.field} title={picker.title}
              value={draftFilters[picker.field]} method={method} coffee={coffee}
              onBack={() => setPicker(null)}
              onPick={value => {
                setDraftFilters(previous => ({ ...previous, [picker.field]: value }));
                setPicker(null);
              }}
            /> : null}
            <View style={{ flexShrink: 1, display: picker ? 'none' : 'flex' }}>
            <View
              style={{
                paddingHorizontal: 20,
                paddingTop: 20,
                paddingBottom: 14,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
                gap: 6,
              }}
            >
              <View
                style={{
                  flexDirection: ar ? 'row-reverse' : 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <Txt heading style={styles.subtitle}>
                  {ar ? 'ابحث على ذوقك' : i18nUi('ابحث على ذوقك', 'Find your kind of coffee')}
                </Txt>
                <Action
                  title={ar ? 'إغلاق' : i18nUi('إغلاق', 'Close')}
                  onPress={() => setFiltersOpen(false)}
                />
              </View>
              <Txt style={styles.muted}>
                {ar
                  ? 'اختر ما يهمك. يمكنك الجمع بين أكثر من شرط.'
                  : i18nUi('اختر ما يهمك. يمكنك الجمع بين أكثر من شرط.', 'Choose what matters to you. Combine any of these filters.')}
              </Txt>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 20, gap: 22 }}
            >
              <View style={{ gap: 10 }}>
                <Txt heading style={{ fontSize: 17, fontWeight: '700' }}>
                  {i18nUi('الإيحاء', 'Tasting note')}
                </Txt>
                <View
                  style={{
                    flexDirection: ar ? 'row-reverse' : 'row',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  {FLAVORS.map((family) => (
                    <Pressable
                      key={family}
                      accessibilityRole="button"
                      accessibilityLabel={i18nUi(flavorLabels[family][0] ?? '', flavorLabels[family][1] ?? '')}
                      accessibilityState={{
                        selected: draftFilters.flavorFamily === family,
                      }}
                      onPress={() =>
                        setDraftFilters((value) => ({
                          ...value,
                          flavorFamily:
                            value.flavorFamily === family ? '' : family,
                        }))
                      }
                      style={{
                        flexDirection: ar ? 'row-reverse' : 'row',
                        alignItems: 'center',
                        gap: 6,
                        borderWidth: 1,
                        borderColor:
                          draftFilters.flavorFamily === family
                            ? colors.brown
                            : colors.line,
                        borderRadius: 16,
                        backgroundColor:
                          draftFilters.flavorFamily === family
                            ? colors.chip
                            : colors.paper,
                        paddingHorizontal: 11,
                        paddingVertical: 8,
                        minHeight: 44,
                      }}
                    >
                      <FlavorIcon note={family} size={22} />
                      <Txt
                        style={{
                          fontSize: 13,
                          fontWeight:
                            draftFilters.flavorFamily === family
                              ? '700'
                              : '400',
                        }}
                      >
                        {i18nUi(flavorLabels[family][0] ?? '', flavorLabels[family][1] ?? '')}
                      </Txt>
                    </Pressable>
                  ))}
                </View>
                <Txt style={styles.label}>{i18nUi('إيحاءات ونكهات أخرى', 'More tasting notes')}</Txt>
                <View style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
                  {quickNotes.map(note => {
                    const title = flavorDisplay(note, locale);
                    const match = (n: string) => normalizeSearch(flavorDisplay(n, locale)) === normalizeSearch(title);
                    const selected = selectedNotes.some(match);
                    const next = (selected ? selectedNotes.filter(n => !match(n)) : [...selectedNotes, ar ? title : note]).join(ar ? '، ' : ', ');
                    return <Pressable key={note} accessibilityRole="button" accessibilityLabel={title}
                      accessibilityState={{ selected, disabled: next.length > 160 }} disabled={next.length > 160}
                      onPress={() => setDraftFilters(value => ({ ...value, flavorNote: next }))}
                      style={[catalogStyles.chip, selected && { backgroundColor: colors.chip, borderColor: colors.brown }]}>
                      <Txt>{title}</Txt>
                    </Pressable>;
                  })}
                </View>
                <Field
                  label={ar ? 'إيحاء محدد' : i18nUi('إيحاء محدد', 'Specific tasting note')}
                  placeholder={
                    ar
                      ? 'مثل: ياسمين، خوخ، شوكولاتة'
                      : i18nUi('مثل: ياسمين، خوخ، شوكولاتة', 'For example: jasmine, peach, chocolate')
                  }
                  value={draftFilters.flavorNote}
                  maxLength={160}
                  onChangeText={(flavorNote) =>
                    setDraftFilters((value) => ({ ...value, flavorNote }))
                  }
                />
              </View>
              <View style={{ gap: 10 }}>
                <Txt heading style={{ fontSize: 17, fontWeight: '700' }}>{i18nUi('التقديم', 'Serving')}</Txt>
                <View
                  style={{
                    flexDirection: ar ? 'row-reverse' : 'row',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  {(
                    [
                      ['', ar ? 'كل الأنواع' : i18nUi('كل الأنواع', 'Any serving')],
                      ['hot', ar ? 'ساخن' : i18nUi('ساخن', 'Hot')],
                      ['cold_or_iced', ar ? 'بارد ومثلّج' : i18nUi('بارد ومثلّج', 'Cold & iced')],
                    ] as const
                  ).map(([id, title]) => (
                    <Action
                      key={id}
                      title={title}
                      selected={draftFilters.servingStyle === id}
                      onPress={() =>
                        setDraftFilters((value) => ({
                          ...value,
                          servingStyle: id,
                        }))
                      }
                    />
                  ))}
                </View>
              </View>
              {([
                {
                  title: ar ? 'الوصفة وصانعها' : i18nUi('الوصفة وصانعها', 'Recipe & creator'),
                  fields: [
                    ['recipeName', ar ? 'اسم الوصفة' : i18nUi('اسم الوصفة', 'Recipe name')],
                    ['creatorName', ar ? 'اسم صانع الوصفة' : i18nUi('اسم صانع الوصفة', 'Recipe creator')],
                    [
                      'creatorCountry',
                      ar
                        ? 'بلد عمل صانع الوصفة'
                        : i18nUi('بلد عمل صانع الوصفة', 'Creator’s operating country'),
                    ],
                    [
                      'recipeCountry',
                      ar
                        ? 'المنشأ الجغرافي للوصفة'
                        : i18nUi('المنشأ الجغرافي للوصفة', 'Recipe’s geographic origin'),
                    ],
                  ],
                },
                {
                  title: ar ? 'البن والمحمصة' : i18nUi('البن والمحمصة', 'Coffee & roaster'),
                  fields: [
                    ['coffeeName', ar ? 'اسم البن' : i18nUi('اسم البن', 'Coffee name')],
                    [
                      'coffeeType',
                      ar ? 'نوع البن أو سلالته' : i18nUi('نوع البن أو سلالته', 'Coffee type or variety'),
                    ],
                    [
                      'coffeeOrigin',
                      ar ? 'بلد زراعة البن' : i18nUi('بلد زراعة البن', 'Coffee growing origin'),
                    ],
                    [
                      'roasterName',
                      ar ? 'الشركة أو المحمصة' : i18nUi('الشركة أو المحمصة', 'Company or roaster'),
                    ],
                  ],
                },
              ] satisfies { title: string; fields: [PickerField, string][] }[]).map((section) => (
                <View key={section.title} style={{ gap: 12 }}>
                  <Txt heading style={{ fontSize: 17, fontWeight: '700' }}>
                    {section.title}
                  </Txt>
                  <View
                    style={{
                      flexDirection: ar ? 'row-reverse' : 'row',
                      flexWrap: 'wrap',
                      gap: 12,
                    }}
                  >
                    {section.fields.map(([id, label]) => (
                      <View
                        key={id}
                        style={{ width: width >= 700 ? '48%' : '100%' }}
                      >
                        <Txt style={styles.label}>{label}</Txt>
                        <Pressable accessibilityRole="button" accessibilityLabel={label}
                          accessibilityValue={{ text: pickerLabel(id, draftFilters[id], locale) }}
                          onPress={() => { Keyboard.dismiss(); setPicker({ field: id, title: label }); }}
                          style={[styles.input, { marginTop: 6, flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }]}>
                          <Txt style={{ flex: 1 }}>{pickerLabel(id, draftFilters[id], locale) || i18nUi('اختر', 'Choose')}</Txt>
                          <Icon name="chevronDown" size={18} color={colors.teal} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
              <Txt style={styles.muted}>
                {ar
                  ? 'بلد الصانع ومصدر الوصفة وبلد زراعة البن معلومات مستقلة؛ تُعرض فقط عندما يذكرها المصدر.'
                  : i18nUi('بلد الصانع ومصدر الوصفة وبلد زراعة البن معلومات مستقلة؛ تُعرض فقط عندما يذكرها المصدر.', 'Creator country, recipe provenance and coffee growing origin are separate facts, used only when stated by a source.')}
              </Txt>
            </ScrollView>
            <View
              style={{
                padding: 20,
                paddingBottom: Platform.OS === 'ios' ? 32 : 20,
                borderTopWidth: 1,
                borderTopColor: colors.line,
                flexDirection: ar ? 'row-reverse' : 'row',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <Action
                title={ar ? 'تطبيق التصفية' : i18nUi('تطبيق التصفية', 'Apply filters')}
                selected
                onPress={() => {
                  Keyboard.dismiss();
                  invalidate();
                  setFilters({ ...draftFilters });
                  setFiltersOpen(false);
                }}
              />
              <Action
                title={ar ? 'إعادة ضبط' : i18nUi('إعادة ضبط', 'Reset filters')}
                onPress={() => setDraftFilters(emptyRecipeFilters())}
              />
            </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
const catalogStyles = StyleSheet.create({
  count: {
    backgroundColor: '#E9F1ED',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 7,
    alignItems: 'center',
    gap: 1,
  },
  chip: {
    minHeight: 44,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.paper,
  },
  chipSelected: { backgroundColor: colors.teal, borderColor: colors.teal },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 9,
    rowGap: 7,
    columnGap: 5,
  },
  fact: { width: '47%', gap: 2 },
  factLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardFooter: {
    marginTop: 'auto',
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
  },
});
