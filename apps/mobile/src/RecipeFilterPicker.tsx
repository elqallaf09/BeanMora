import { useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, View } from './native';
import { Action, Field, Language, Txt, colors, styles, useLabels } from './ui';
import { publicSupabase } from './client';
import { accountCountries, accountCountryName } from './core/account-profile';
import { coffeeVarieties } from './core/coffee-label-vocabulary';
import { normalizeSearch } from './core/deepSearch';
import { emptyRecipeFilters, recipePageQuery, RECIPE_PAGE_SIZE, type RecipeSearch } from './recipeDiscovery';
import type { Locale } from './copy';

type CatalogField = 'recipeName' | 'creatorName' | 'coffeeName' | 'roasterName' | 'coffeeType';
export type PickerField = CatalogField | 'creatorCountry' | 'recipeCountry' | 'coffeeOrigin';
type Choice = { value: string; label: string; aliases?: string };
type Name = { name_ar?: string; name_en?: string };
type ChoiceRow = {
  title?: string; title_ar?: string; source_author_name?: string; source_coffee_name?: string;
  source_varietal?: string; source_roaster_name?: string; recipe_type?: string;
  author?: { name?: string; username?: string };
  meta?: Record<string, unknown>;
  bean?: Name & { varietal?: string; roaster?: Name };
  product?: Name & { origin_type?: string; lot?: { varietal?: string }; roaster?: Name };
};
const countryField = (field: PickerField): field is 'creatorCountry' | 'recipeCountry' | 'coffeeOrigin' =>
  field === 'creatorCountry' || field === 'recipeCountry' || field === 'coffeeOrigin';
const columns: Record<CatalogField, string> = {
  recipeName: 'title,title_ar',
  creatorName: 'meta:source_brew_parameters->discovery,source_author_name,recipe_type,author:profiles!user_id(name,username)',
  coffeeName: 'meta:source_brew_parameters->discovery,source_coffee_name,bean:beans!bean_id(name_ar,name_en),product:roasted_products!roasted_product_id(name_ar,name_en)',
  roasterName: 'meta:source_brew_parameters->discovery,source_roaster_name,bean:beans!bean_id(roaster:roasters(name_ar,name_en)),product:roasted_products!roasted_product_id(roaster:roasters(name_ar,name_en))',
  coffeeType: 'meta:source_brew_parameters->discovery,source_varietal,bean:beans!bean_id(varietal),product:roasted_products!roasted_product_id(origin_type,lot:coffee_lots(varietal))',
};
const varieties: readonly (readonly string[])[] = [
  ['Arabica', 'أرابيكا'], ['Robusta', 'روبوستا'], ...coffeeVarieties,
];
const varietyLabel = (group: readonly string[], locale: Locale) =>
  locale === 'ar' ? group.find(name => /\p{Script=Arabic}/u.test(name)) ?? group[0] : group[0];

export function pickerLabel(field: PickerField, value: string, locale: Locale) {
  if (countryField(field)) {
    const country = accountCountries.find(c => c.en === value);
    if (country) return accountCountryName(country.code, locale);
  }
  if (field === 'coffeeType') {
    const group = varieties.find(g => g[0] === value);
    if (group) return varietyLabel(group, locale);
  }
  return value;
}

function rowChoices(row: ChoiceRow, field: CatalogField, ar: boolean): string[] {
  const meta = row.meta ?? {};
  const named = (name?: Name) => ar ? name?.name_ar || name?.name_en : name?.name_en || name?.name_ar;
  const localized = (key: string) => ar ? meta[key + '_ar'] || meta[key] : meta[key] || meta[key + '_ar'];
  let values: unknown[];
  switch (field) {
    case 'recipeName': values = [ar ? row.title_ar || row.title : row.title || row.title_ar]; break;
    case 'creatorName':
      values = [localized('creator_name'), row.source_author_name];
      if (row.recipe_type === 'community' || row.recipe_type === 'personal') values.push(row.author?.name, row.author?.username);
      break;
    case 'coffeeName': {
      const applicable = localized('applicable_coffee_names');
      values = [localized('coffee_name'), row.source_coffee_name, named(row.bean), named(row.product),
        ...(Array.isArray(applicable) ? applicable : [])];
      break;
    }
    case 'coffeeType': values = [localized('coffee_type'), row.source_varietal, row.bean?.varietal, row.product?.lot?.varietal, row.product?.origin_type]; break;
    case 'roasterName': values = [localized('roaster_name'), row.source_roaster_name, named(row.bean?.roaster), named(row.product?.roaster)]; break;
  }
  return values.flatMap(v => typeof v === 'string' && v.trim() ? [v.trim().slice(0, 160)] : []);
}

export function RecipeFilterPicker({ field, title, value, method, coffee, onPick, onBack }: {
  field: PickerField; title: string; value: string; method: RecipeSearch['method']; coffee: RecipeSearch['coffee'];
  onPick: (value: string) => void; onBack: () => void;
}) {
  const locale = useContext(Language), L = useLabels();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [names, setNames] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const term = search.trim();

  useEffect(() => {
    if (countryField(field)) return;
    const controller = new AbortController();
    setBusy(true);
    setFailed(false);
    const timer = setTimeout(async () => {
      try {
        if (!publicSupabase) throw new Error('Catalog unavailable');
        const result = await recipePageQuery(publicSupabase, {
          query: '', method, coffee, filters: { ...emptyRecipeFilters(), [field]: term },
        }, page, columns[field], controller.signal);
        if (controller.signal.aborted) return;
        if (result.error) throw result.error;
        const rows = (result.data ?? []) as ChoiceRow[];
        const options = rows.flatMap(row => rowChoices(row, field, locale === 'ar'));
        setNames(old => [...new Set([...(page ? old : []), ...options])]);
        setMore(result.count == null ? rows.length === RECIPE_PAGE_SIZE : (page + 1) * RECIPE_PAGE_SIZE < result.count);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, term ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [field, locale, term, page, method, coffee, attempt]);

  const choices = useMemo(() => {
    let base: Choice[] = [];
    if (countryField(field)) base = accountCountries.map(c => ({
      value: c.en, label: accountCountryName(c.code, locale), aliases: [c.ar, c.en, c.code].join(' '),
    }));
    if (field === 'coffeeType') base = varieties.map(g => ({
      value: g[0], label: varietyLabel(g, locale), aliases: g.join(' '),
    }));
    if (value) base.push({ value, label: pickerLabel(field, value, locale) });
    const q = normalizeSearch(term);
    const unique = new Map<string, Choice>();
    for (const option of [...base, ...names.map(name => ({ value: name, label: name, aliases: '' }))]) {
      if (!normalizeSearch([option.label, option.value, option.aliases].join(' ')).includes(q)) continue;
      const key = normalizeSearch(option.label);
      if (!unique.has(key)) unique.set(key, option);
    }
    return [...unique.values()].sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [field, locale, names, term, value]);

  function pick(next: string) { Keyboard.dismiss(); onPick(next); }
  return <View testID="recipe-filter-picker" style={{ flexShrink: 1, padding: 18, gap: 10 }}>
    <View style={{ flexDirection: locale === 'ar' ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Txt heading style={[styles.subtitle, { flex: 1 }]}>{title}</Txt>
      <Action title={L('رجوع', 'Back')} onPress={() => { Keyboard.dismiss(); onBack(); }} />
    </View>
    <Field label={L('ابحث في القائمة', 'Search this list')} value={search} maxLength={160} autoCorrect={false}
      onChangeText={text => { if (text.trim() !== term) { setNames([]); setPage(0); setMore(false); } setSearch(text); }} />
    <Action title={L('الكل', 'Any')} onPress={() => pick('')} />
    {term && !choices.some(c => c.label === term || c.value === term) ?
      <Action title={term} onPress={() => pick(term)} /> : null}
    <FlatList data={choices} ListEmptyComponent={!busy && !failed && !more ? <Txt style={styles.muted}>{L('لا توجد نتائج', 'No results')}</Txt> : null}
      keyboardShouldPersistTaps="handled" keyExtractor={c => c.label}
      style={{ flexGrow: 0 }} renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={item.label}
        accessibilityState={{ selected: item.value === value }} onPress={() => pick(item.value)}
        style={{ minHeight: 46, justifyContent: 'center', paddingHorizontal: 10, backgroundColor: item.value === value ? colors.chip : colors.paper, borderBottomColor: colors.line, borderBottomWidth: 1 }}>
        <Txt>{item.label}</Txt>
      </Pressable>}
      ListFooterComponent={busy ? <ActivityIndicator color={colors.teal} /> : failed ?
        <Action title={L('إعادة المحاولة', 'Retry')} onPress={() => setAttempt(n => n + 1)} /> : more ?
        <Action title={L('المزيد', 'More')} onPress={() => { setMore(false); setPage(n => n + 1); }} /> : null}
    />
  </View>;
}
