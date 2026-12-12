import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from './native';
import { supabase } from './client';
import { localeLabel } from './localeText';
import type { Locale } from './copy';
import type { MemberIdentity } from './core/member-social';
import { Action, IconButton, Txt, colors, styles } from './ui';

type Notice = {
  id: string; type: string; entity_type: string | null; entity_id: string | null;
  created_at: string; actor_id: string | null; is_read: boolean;
};
type Entry = Notice & { actor?: MemberIdentity };
type Counts = { total: number; messages: number };
const fields = 'id,type,entity_type,entity_id,created_at,actor_id,is_read';
const empty = { total: 0, messages: 0 };

export function ActivityButton({ name, count, label, onPress }: {
  name: 'bell' | 'inbox'; count: number; label: string; onPress: () => void;
}) {
  return <View>
    <IconButton name={name} label={label} onPress={onPress} />
    {count > 0 && <View pointerEvents="none" testID={name + '-unread'}
      style={{ position: 'absolute', top: 0, right: 0, minWidth: 17, borderRadius: 10,
        paddingHorizontal: 4, backgroundColor: colors.teal, alignItems: 'center' }}>
      <Txt heading style={{ color: '#fff', fontSize: 11, lineHeight: 17 }}>{count > 99 ? '99+' : count}</Txt>
    </View>}
  </View>;
}

function label(row: Entry, locale: Locale) {
  const L = (ar: string, en: string) => localeLabel(locale, ar, en);
  const who = row.actor?.username ? '@' + row.actor.username : row.actor?.name || L('عضو', 'member');
  switch (row.type) {
    case 'direct_message': return who + ' · ' + L('أرسل إليك رسالة خاصة', 'Sent you a private message');
    case 'comment': return who + ' · ' + (row.entity_type === 'recipe' ? L('علّق على وصفتك', 'Commented on your recipe') : L('علّق على منشورك', 'Commented on your post'));
    case 'reply': return who + ' · ' + L('ردّ على تعليقك', 'Replied to your comment');
    case 'member_added_bean': return L('الحساب: ', 'Account: ') + who + ' · ' + L('أضاف بن', 'added a coffee');
    case 'member_added_roaster': return L('الحساب: ', 'Account: ') + who + ' · ' + L('أضاف محمصة', 'added a roastery');
    case 'story_warning': return L('تحذير: القصة خارج موضوع القهوة. تكرارها يوقف المشاركة والرسائل.', 'Warning: your story is off-topic. Repetition suspends participation and messages.');
    case 'community_suspended': return L('تم إيقاف المشاركة والرسائل بسبب تكرار المخالفة.', 'Community participation and messages are suspended after repeated violations.');
    default: return L('نشاط جديد', 'New activity');
  }
}

export function useMemberNotifications(owner: string | null, locale: Locale, openChat: (actor: MemberIdentity, id: string) => void,
  openPost: (post: string) => void, fail: (text: string) => void, openRecipe?: (recipe: string) => void) {
  const [list, setList] = useState<{ owner: string; rows: Entry[] | null } | null>(null);
  const [counts, setCounts] = useState<Counts & { owner: string }>();
  const [tap, setTap] = useState<string | null>(null);
  const current = useRef(owner);
  current.current = owner;
  const reads = useRef(0), loads = useRef(0);
  const refresh = useCallback(async () => {
    if (!owner || !supabase || current.current !== owner || AppState.currentState !== 'active') return;
    const seq = ++reads.current;
    const { data, error } = await supabase.rpc('unread_activity_counts');
    if (!error && data && current.current === owner && seq === reads.current && Number.isInteger(data.total)) {
      setCounts(old => old?.owner === owner && old.total === data.total && old.messages === data.messages
        ? old : { owner, total: data.total, messages: data.messages });
    }
  }, [owner]);
  useEffect(() => {
    setList(null);
    setCounts(undefined);
    if (!owner) return;
    void refresh();
    // A single indexed count covers both badges, even on web without native push.
    const timer = setInterval(() => void refresh(), 20000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { loads.current++; reads.current++; clearInterval(timer); subscription.remove(); };
  }, [owner, refresh]);
  const close = () => { loads.current++; setList(null); };
  const L = (ar: string, en: string) => localeLabel(locale, ar, en);
  const errorMessage = L('تعذّر تحميل التنبيهات.', 'Could not load notifications.');
  async function load(id?: string) {
    if (!owner || !supabase) return;
    const seq = ++loads.current;
    const active = () => current.current === owner && seq === loads.current;
    if (!id) setList({ owner, rows: null });
    const query = supabase.from('notifications').select(fields).eq('user_id', owner);
    const result = await (id ? query.eq('id', id).limit(1) : query.order('is_read').order('created_at', { ascending: false }).limit(50));
    if (!active()) return;
    if (result.error) { close(); fail(errorMessage); return; }
    const rows = (result.data ?? []) as Notice[];
    const actors = [...new Set(rows.flatMap(n => n.actor_id ? [n.actor_id] : []))];
    const people = actors.length ? await supabase.from('profiles')
      .select('id,username,name,avatar_url,is_private').in('id', actors) : { data: [] };
    if (!active()) return;
    const profiles = new Map(((people.data ?? []) as MemberIdentity[]).map(p => [p.id, p]));
    const entries = rows.map(row => ({ ...row, actor: profiles.get(row.actor_id ?? '') }));
    if (id) {
      if (entries[0]) void open(entries[0]);
      else fail(L('هذا المحتوى غير متاح للعرض الآن.', 'This content is not available now.'));
    } else {
      setList({ owner, rows: entries });
      void refresh();
    }
  }
  async function mark(ids: string[]) {
    if (!owner || !supabase || current.current !== owner || !ids.length) return;
    const { error } = await supabase.from('notifications').update({ is_read: true })
      .eq('user_id', owner).in('id', ids).eq('is_read', false);
    if (current.current !== owner) return;
    if (error) { close(); fail(errorMessage); return; }
    setList(old => old?.owner === owner && old.rows
      ? { owner, rows: old.rows.map(n => ids.includes(n.id) ? { ...n, is_read: true } : n) } : old);
    void refresh();
  }
  async function open(row: Entry) {
    if (!supabase || !owner || current.current !== owner) return;
    if (row.type === 'direct_message') {
      const seq = ++loads.current;
      const { data } = await supabase.from('direct_conversations').select('id,user_a,user_b')
        .eq('id', row.entity_id).maybeSingle();
      if (current.current !== owner || seq !== loads.current) return;
      close();
      if (!data || !row.actor || ![data.user_a, data.user_b].includes(owner)
        || ![data.user_a, data.user_b].includes(row.actor.id)) {
        fail(L('هذا المحتوى غير متاح للعرض الآن.', 'This content is not available now.')); return;
      }
      openChat(row.actor, data.id);
    } else if (row.entity_type === 'post' && row.entity_id) {
      close();
      openPost(row.entity_id);
    } else if (row.entity_type === 'recipe' && row.entity_id && openRecipe) {
      close();
      openRecipe(row.entity_id);
    }
    if (!row.is_read) void mark([row.id]);
  }
  // Cold starts may deliver the tap before the auth session is restored.
  useEffect(() => {
    if (owner && tap) { setTap(null); void load(tap); }
  }, [owner, tap]);
  const visible = !!list && list.owner === owner;
  const rows = visible ? list.rows : null;
  const content = !rows ? <Txt>{L('جارٍ التحميل…', 'Loading…')}</Txt>
    : !rows.length ? <Txt style={styles.muted}>{L('لا توجد تنبيهات حالياً.', 'No notifications right now.')}</Txt>
    : <>
      {rows.some(row => !row.is_read) && <Action compact title={L('تحديد المعروض كمقروء', 'Mark displayed as read')}
        onPress={() => void mark(rows.filter(n => !n.is_read).map(n => n.id))} />}
      {rows.map(row => <Pressable key={row.id} accessibilityRole="button" testID={'notification-' + row.id}
        onPress={() => void open(row)} style={{ padding: 12, marginVertical: 3, borderRadius: 12,
          backgroundColor: row.is_read ? colors.paper : colors.chip }}>
        <Txt heading={!row.is_read}>{label(row, locale)}</Txt>
        <Txt style={styles.muted}>{new Date(row.created_at).toLocaleString(locale + '-u-nu-latn')}</Txt>
      </Pressable>)}
    </>;
  return { visible, content, close, refresh, show: () => void load(), counts: counts?.owner === owner ? counts : empty,
    activity: (id: string, tapped: boolean) => { if (tapped) setTap(id); else if (visible) void load(); else void refresh(); } };
}
