import { useContext, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from './native';
import { supabase } from './client';
import { categoryLabel, loadEquipment, type EquipmentItem } from './catalog';
import { requireMember } from './core/member-contributions';
import type { CoffeeItem } from './data';
import { matchesDeepSearch } from './core/deepSearch';
import { CatalogPhoto } from './CatalogPhoto';
import { Icon, Language, Txt, colors, styles, useLabels } from './ui';

export type QuickAddKind = 'equipment' | 'bean';
const LIMIT = 30;

/** One-tap adding of equipment and coffee bags from a bottom sheet. */
export function QuickAddSheet({ userId, coffees, initial, close, changed, manage }: {
  userId: string;
  coffees: CoffeeItem[];
  initial: QuickAddKind;
  close: () => void;
  changed: () => void;
  manage: (kind: QuickAddKind) => void;
}) {
  const L = useLabels();
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const row = ar ? 'row-reverse' as const : 'row' as const;
  const [kind, setKind] = useState<QuickAddKind>(initial);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [catalog, setCatalog] = useState<EquipmentItem[] | null>(null);
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [dirty, setDirty] = useState(false);
  // The profile reloads once the sheet closes, not after every add, so the sheet keeps its place.
  const finish = () => { if (dirty) changed(); close(); };
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void Promise.all([
      loadEquipment(supabase, locale),
      supabase.from('user_equipment').select('equipment_model_id').eq('user_id', userId).is('archived_at', null),
      supabase.from('user_bean_inventory').select('roasted_product_id,legacy_bean_id').eq('user_id', userId).is('archived_at', null),
    ]).then(([items, gear, bags]) => {
      if (!alive) return;
      setCatalog(items);
      const ids = new Set<string>();
      for (const r of (gear.data ?? []) as { equipment_model_id: string | null }[]) if (r.equipment_model_id) ids.add('equipment:' + r.equipment_model_id);
      for (const r of (bags.data ?? []) as { roasted_product_id: string | null; legacy_bean_id: string | null }[])
        ids.add(r.roasted_product_id ? 'product:' + r.roasted_product_id : 'bean:' + r.legacy_bean_id);
      setOwned(ids);
    }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [userId, locale]);

  const categories = useMemo(() => [...new Set((catalog ?? []).map(e => e.category))].filter(c => c !== 'other'), [catalog]);
  const gear = useMemo(() => (catalog ?? [])
    .filter(e => (!category || e.category === category) && (!query.trim() || matchesDeepSearch([e.name, e.originalName, e.brand, categoryLabel(e.category, locale)].filter(Boolean).join(' '), query)))
    .slice(0, LIMIT), [catalog, category, query, locale]);
  const beans = useMemo(() => coffees
    .filter(c => !query.trim() || matchesDeepSearch([c.name, c.roaster, c.origin, c.flavors.join(' '), c.searchDocument].filter(Boolean).join(' '), query))
    .slice(0, LIMIT), [coffees, query]);

  async function add(key: string, insert: () => PromiseLike<{ error: unknown }>) {
    if (!supabase || busy) return;
    setBusy(key); setError(false);
    try {
      await requireMember(supabase, userId);
      const { error: failed } = await insert();
      if (failed) throw failed;
      setOwned(previous => new Set(previous).add(key));
      setDirty(true);
    } catch { setError(true); } finally { setBusy(null); }
  }
  const addGear = (e: EquipmentItem) => add('equipment:' + e.id, () => supabase!.from('user_equipment')
    .insert({ user_id: userId, equipment_model_id: e.id, category: e.category, is_default: false }));
  const addBean = (c: CoffeeItem) => add(c.kind + ':' + (c.kind === 'product' ? c.id : c.beanId ?? c.id), () => supabase!.from('user_bean_inventory')
    .insert(c.kind === 'product' ? { user_id: userId, roasted_product_id: c.id, legacy_bean_id: null } : { user_id: userId, roasted_product_id: null, legacy_bean_id: c.beanId ?? c.id }));

  const tab = (value: QuickAddKind, label: string) => {
    const on = kind === value;
    return <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}
      onPress={() => { setKind(value); setQuery(''); setCategory(''); }}
      style={{ flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.paper : 'transparent' }}>
      <Txt style={{ fontSize: 15, fontWeight: on ? '700' : '500', color: on ? colors.ink : colors.muted }}>{label}</Txt>
    </Pressable>;
  };
  const addButton = (key: string, name: string, onPress: () => void) => {
    const done = owned.has(key);
    return <Pressable accessibilityRole="button" accessibilityLabel={(done ? L('أُضيف: ', 'Added: ') : L('أضف: ', 'Add: ')) + name}
      disabled={done || busy !== null} onPress={onPress}
      style={{ minWidth: 76, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10,
        backgroundColor: done ? '#E3F0EE' : colors.teal, opacity: busy === key ? 0.6 : 1 }}>
      <Txt style={{ fontSize: 13, fontWeight: '700', color: done ? '#0F5E61' : '#FFFFFF' }}>{done ? L('✓ أُضيف', '✓ Added') : L('+ أضف', '+ Add')}</Txt>
    </Pressable>;
  };
  const card = (key: string, name: string, sub: string, image: string | null, onPress: () => void) =>
    <View key={key} testID="quick-add-item" style={{ flexDirection: row, alignItems: 'center', gap: 12, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 10 }}>
      <View style={{ width: 52, height: 52, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.chip }}>
        {image ? <CatalogPhoto uri={image} height={52} alt={name} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt numberOfLines={2} style={{ fontSize: 14, fontWeight: '600' }}>{name}</Txt>
        {sub ? <Txt numberOfLines={1} style={[styles.muted, { fontSize: 12 }]}>{sub}</Txt> : null}
      </View>
      {addButton(key, name, onPress)}
    </View>;

  return <Modal transparent visible animationType="slide" onRequestClose={finish}>
    <View style={{ flex: 1, backgroundColor: '#2B1D1473', justifyContent: 'flex-end' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={L('إغلاق', 'Close')} onPress={finish} style={{ flex: 1 }} />
      <View testID="quick-add-sheet" style={{ height: '88%', width: '100%', maxWidth: 640, alignSelf: 'center', backgroundColor: colors.cream, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 10, gap: 12 }}>
        <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: '#CDBBA4', alignSelf: 'center' }} />
        <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt heading style={{ fontSize: 20, fontWeight: '700' }}>{L('أضف لركن قهوتك', 'Add to your coffee corner')}</Txt>
          <Pressable accessibilityRole="button" accessibilityLabel={L('إغلاق', 'Close')} onPress={finish} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" size={22} color={colors.ink} />
          </Pressable>
        </View>
        <View accessibilityRole="tablist" style={{ flexDirection: row, backgroundColor: colors.chip, borderRadius: 12, padding: 4 }}>
          {tab('equipment', L('معدة', 'Equipment'))}
          {tab('bean', L('بن', 'Coffee'))}
        </View>
        <View style={{ flexDirection: row, alignItems: 'center', gap: 8, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 14, minHeight: 48 }}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput value={query} onChangeText={setQuery} accessibilityLabel={L('ابحث بالاسم', 'Search by name')}
            placeholder={kind === 'equipment' ? L('اكتب اسم المعدة…', 'Type the equipment name…') : L('اكتب اسم البن أو المحمصة…', 'Type a coffee or roaster…')}
            placeholderTextColor={colors.muted} style={{ flex: 1, fontSize: 15, color: colors.ink, textAlign: ar ? 'right' : 'left', paddingVertical: 10 }} />
        </View>
        {kind === 'equipment' && categories.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, flexDirection: row }}>
          {categories.map(c => {
            const on = category === c;
            return <Pressable key={c} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setCategory(on ? '' : c)}
              style={{ paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: on ? colors.ink : colors.line, backgroundColor: on ? colors.ink : colors.paper }}>
              <Txt style={{ fontSize: 13, color: on ? colors.cream : colors.ink }}>{categoryLabel(c, locale)}</Txt>
            </Pressable>;
          })}
        </ScrollView> : null}
        {error ? <Txt accessibilityRole="alert" style={styles.error}>{L('تعذّرت الإضافة. حاول مرة أخرى.', 'Could not add. Try again.')}</Txt> : null}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 28 }}>
          {kind === 'equipment'
            ? catalog === null ? <Txt style={styles.muted}>{L('جارٍ التحميل…', 'Loading…')}</Txt>
              : gear.map(e => card('equipment:' + e.id, e.name, categoryLabel(e.category, locale), e.imageUrl, () => void addGear(e)))
            : beans.map(c => card(c.kind + ':' + (c.kind === 'product' ? c.id : c.beanId ?? c.id), c.name,
              [c.roaster, c.flavors.slice(0, 3).join('، ')].filter(Boolean).join(' · '), c.imageUrl, () => void addBean(c)))}
          {(kind === 'equipment' ? catalog !== null && !gear.length : !beans.length) ? <Txt style={[styles.muted, { textAlign: 'center', padding: 12 }]}>{L('ما لقينا نتيجة بهذا الاسم.', 'Nothing found with that name.')}</Txt> : null}
          <Pressable accessibilityRole="button" onPress={() => { if (dirty) changed(); manage(kind); }} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Txt style={{ color: colors.teal, fontSize: 14 }}>{kind === 'equipment' ? L('إدارة معداتي', 'Manage my equipment') : L('إدارة أكياسي', 'Manage my bags')}</Txt>
          </Pressable>
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
