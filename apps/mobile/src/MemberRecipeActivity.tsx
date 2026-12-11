import { useContext, useEffect, useState } from 'react';
import { Pressable, View } from './native';
import { publicSupabase, supabase } from './client';
import { methodLabel } from './localizedContent';
import { Icon, Language, Txt, colors, styles, useLabels } from './ui';

type Row = { id: string; title: string; titleAr: string | null; method: string | null; used: boolean };

/** Recipes a member opened, marked when they started brewing them. */
export function MemberRecipeActivity({ memberId, open }: { memberId: string; open: (id: string) => void }) {
  const L = useLabels();
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    const db = supabase ?? publicSupabase;
    if (!db) return;
    let alive = true;
    void (async () => {
      const activity = await db.rpc('member_recipe_activity', { p_user: memberId });
      if (activity.error) throw activity.error;
      const list = (activity.data ?? []) as { recipe_id: string; used_at: string | null }[];
      if (!list.length) { if (alive) setRows([]); return; }
      const recipes = await db.from('recipes').select('id,title,title_ar,brew_method').in('id', list.map(r => r.recipe_id));
      if (recipes.error) throw recipes.error;
      const byId = new Map(((recipes.data ?? []) as { id: string; title: string; title_ar: string | null; brew_method: string | null }[]).map(r => [r.id, r]));
      if (alive) setRows(list.flatMap(r => {
        const recipe = byId.get(r.recipe_id);
        return recipe ? [{ id: recipe.id, title: recipe.title, titleAr: recipe.title_ar, method: recipe.brew_method, used: !!r.used_at }] : [];
      }));
    })().catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, [memberId]);
  if (!rows?.length) return null;
  const row = ar ? 'row-reverse' as const : 'row' as const;
  return <View testID="member-recipe-activity" style={{ gap: 8 }}>
    <Txt heading style={styles.subtitle}>{L('وصفات فتحها وجرّبها', 'Recipes opened and tried')}</Txt>
    {rows.map(r => <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={(ar ? r.titleAr || r.title : r.title)}
      onPress={() => open(r.id)}
      style={{ flexDirection: row, alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt numberOfLines={2} style={{ fontSize: 14, fontWeight: '600' }}>{ar ? r.titleAr || r.title : r.title}</Txt>
        {r.method ? <Txt style={[styles.muted, { fontSize: 12 }]}>{methodLabel(r.method, locale)}</Txt> : null}
      </View>
      <View style={{ flexDirection: row, alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: r.used ? '#E3F0EE' : colors.chip }}>
        <Icon name={r.used ? 'play' : 'eye'} size={12} color={r.used ? colors.teal : colors.muted} />
        <Txt style={{ fontSize: 12, color: r.used ? colors.teal : colors.muted }}>{r.used ? L('جرّبها', 'Tried') : L('فتحها', 'Opened')}</Txt>
      </View>
    </Pressable>)}
  </View>;
}
