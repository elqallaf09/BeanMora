import { useContext, useEffect, useState } from 'react';
import { View } from './native';
import { publicSupabase, supabase } from './client';
import { guestKey } from './core/guest-views';
import { Icon, Language, Txt, colors, useLabels } from './ui';

export type ActivityKind = 'recipe' | 'bean' | 'product' | 'post';
export type ActivityAction = 'view' | 'use' | 'share';
export type ContentStatsRow = { views: number; uses: number; shares: number };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const recorded = new Set<string>();

/** Counts one person once per item and action; the server ignores private items. */
export function recordActivity(kind: ActivityKind, target: string | null | undefined, action: ActivityAction) {
  const db = supabase ?? publicSupabase;
  if (!db || !target || !uuid.test(target)) return;
  const key = kind + ':' + target + ':' + action;
  // Views are counted once a session; a share or a brew may repeat (the server keeps one row anyway).
  if (action === 'view' && recorded.has(key)) return;
  recorded.add(key);
  void guestKey().then(guest => db.rpc('record_content_activity', { p_kind: kind, p_target: target, p_action: action, p_guest: guest }))
    .then(result => { if (result?.error) recorded.delete(key); }, () => recorded.delete(key));
}

export async function loadContentStats(kind: ActivityKind, ids: string[]): Promise<Record<string, ContentStatsRow>> {
  const db = supabase ?? publicSupabase;
  const valid = [...new Set(ids.filter(id => uuid.test(id)))].slice(0, 200);
  if (!db || !valid.length) return {};
  const { data, error } = await db.rpc('content_stats', { p_kind: kind, p_ids: valid });
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { target: string; views: number | string; uses: number | string; shares: number | string }[])
    .map(row => [row.target, { views: Number(row.views), uses: Number(row.uses), shares: Number(row.shares) }]));
}

export function useContentStats(kind: ActivityKind, ids: string[], refresh = 0) {
  const [stats, setStats] = useState<Record<string, ContentStatsRow>>({});
  const key = ids.join(',');
  useEffect(() => {
    let alive = true;
    void loadContentStats(kind, ids).then(rows => { if (alive) setStats(rows); }).catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, key, refresh]);
  return stats;
}

/** "120 views · 14 used · 3 shares" under a recipe, coffee or post. */
export function ContentStats({ stats, uses = false, compact = false }: { stats?: ContentStatsRow; uses?: boolean; compact?: boolean }) {
  const L = useLabels();
  const ar = useContext(Language) === 'ar';
  if (!stats) return null;
  const n = (value: number) => value.toLocaleString('en-US');
  const items: [string, 'eye' | 'play' | 'share', string][] = [
    [L('مشاهدة', 'views'), 'eye', n(stats.views)],
    ...(uses ? [[L('استخدمها', 'brewed it'), 'play', n(stats.uses)] as [string, 'play', string]] : []),
    [L('مشاركة', 'shares'), 'share', n(stats.shares)],
  ];
  return <View testID="content-stats" accessible accessibilityLabel={items.map(([label, , value]) => value + ' ' + label).join('، ')}
    style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: compact ? 10 : 14, alignItems: 'center' }}>
    {items.map(([label, icon, value]) => <View key={icon} style={{ flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 }}>
      <Icon name={icon} size={compact ? 13 : 15} color={colors.muted} />
      <Txt style={{ fontSize: compact ? 12 : 13, color: colors.muted }}><Txt style={{ fontSize: compact ? 12 : 13, fontWeight: '700', color: colors.ink }}>{value}</Txt> {label}</Txt>
    </View>)}
  </View>;
}
