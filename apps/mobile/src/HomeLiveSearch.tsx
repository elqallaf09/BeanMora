import { useContext, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from './native';
import type { CoffeeItem, RecipeItem } from './data';
import type { SearchScope } from './SearchScopePicker';
import { matchesDeepSearch } from './core/deepSearch';
import { methodLabel } from './localizedContent';
import { Icon, Language, Txt, colors, useLabels, type IconName } from './ui';

const PER_KIND = 5;
type Hit = { key: string; icon: IconName; title: string; subtitle: string; open: () => void };

/** Results appear under the search box while typing; no search button needed. */
export function HomeLiveSearch({ query, scope, recipes, coffees, openRecipe, openCoffee, openRoaster, showAll }: {
  query: string; scope: SearchScope; recipes: RecipeItem[]; coffees: CoffeeItem[];
  openRecipe: (item: RecipeItem) => void; openCoffee: (item: CoffeeItem) => void;
  openRoaster: (name: string) => void; showAll: () => void;
}) {
  const locale = useContext(Language), ar = locale === 'ar', L = useLabels();
  const [typed, setTyped] = useState(query.trim());
  useEffect(() => { const timer = setTimeout(() => setTyped(query.trim()), 250); return () => clearTimeout(timer); }, [query]);
  const hits = useMemo(() => {
    if (typed.length < 2) return [];
    const out: Hit[] = [];
    if (scope === 'search' || scope === 'recipes') {
      out.push(...recipes.filter(r => matchesDeepSearch([r.title, r.originalTitle, r.author, r.flavors.join(' '), r.discovery?.coffeeName,
        r.discovery?.roasterName, r.discovery?.flavorNotes.join(' '), methodLabel(r.method, locale) ?? ''].filter(Boolean).join(' '), typed))
        .slice(0, PER_KIND).map((r): Hit => ({ key: 'r' + r.id, icon: 'espresso', title: r.title, subtitle: [methodLabel(r.method, locale) ?? '', r.author].filter(Boolean).join(' · '), open: () => openRecipe(r) })));
    }
    if (scope === 'search' || scope === 'beans') {
      out.push(...coffees.filter(c => matchesDeepSearch([c.name, c.roaster, c.origin, (c.flavors ?? []).join(' '), c.searchDocument].filter(Boolean).join(' '), typed))
        .slice(0, PER_KIND).map((c): Hit => ({ key: 'c' + c.id, icon: 'bean', title: c.name ?? '', subtitle: [c.roaster, c.origin].filter(Boolean).join(' · '), open: () => openCoffee(c) })));
    }
    if (scope === 'search' || scope === 'roasters') {
      const names = [...new Set(coffees.map(c => c.roaster ?? '').filter(Boolean))].filter(name => matchesDeepSearch(name, typed)).slice(0, PER_KIND);
      out.push(...names.map((name): Hit => ({ key: 'm' + name, icon: 'roaster', title: name, subtitle: L('محمصة', 'Roaster'), open: () => openRoaster(name) })));
    }
    return out;
  }, [typed, scope, recipes, coffees, locale, L, openRecipe, openCoffee, openRoaster]);
  if (typed.length < 2) return null;
  const row = ar ? 'row-reverse' as const : 'row' as const, align = ar ? 'right' as const : 'left' as const;
  return <View testID="home-live-results" style={{ backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 6, gap: 2 }}>
    {hits.map(hit => <Pressable key={hit.key} testID="home-live-result" accessibilityRole="button" accessibilityLabel={hit.title} onPress={hit.open}
      style={({ pressed }) => ({ flexDirection: row, alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 8, borderRadius: 12, backgroundColor: pressed ? colors.chip : 'transparent' })}>
      <Icon name={hit.icon} size={20} color={colors.brown} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', textAlign: align }}>{hit.title}</Txt>
        {hit.subtitle ? <Txt numberOfLines={1} style={{ fontSize: 12, color: colors.muted, textAlign: align }}>{hit.subtitle}</Txt> : null}
      </View>
    </Pressable>)}
    {!hits.length ? <Txt style={{ color: colors.muted, fontSize: 13, padding: 8, textAlign: align }}>{L('لا توجد نتائج سريعة، اعرض كل النتائج', 'No quick matches; see all results')}</Txt> : null}
    <Pressable testID="home-live-all" accessibilityRole="button" accessibilityLabel={L(`عرض كل النتائج لـ «${typed}»`, `See all results for “${typed}”`)} onPress={showAll}
      style={{ flexDirection: row, alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 8 }}>
      <Icon name="search" size={18} color={colors.teal} />
      <Txt style={{ color: colors.teal, fontWeight: '700', fontSize: 14 }}>{L(`عرض كل النتائج لـ «${typed}»`, `See all results for “${typed}”`)}</Txt>
    </Pressable>
  </View>;
}
