import { useContext, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from './native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from './client';
import { MemberAvatar } from './MemberAvatar';
import { Icon, Language, Txt, useLabels } from './ui';

type Row = { id: string; user_id: string; parent_comment_id: string | null; body: string; created_at: string };
type Person = { id: string; name: string | null; username: string | null; avatar_url: string | null };
const EMOJI = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];
const bg = '#1C1C1EFF', line = '#FFFFFF1F', text = '#FFFFFFFF', muted = '#FFFFFF99';

function ago(iso: string, ar: boolean) {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return ar ? `${m} د` : `${m}m`;
  const h = Math.round(m / 60); if (h < 24) return ar ? `${h} س` : `${h}h`;
  const d = Math.round(h / 24); return ar ? `${d} ي` : `${d}d`;
}

/** Comments open over the video, like Instagram Reels: read, reply and post without leaving it. */
export function ReelComments({ postId, author, userId, login, close, counted }: {
  postId: string; author: string; userId: string | null; login: () => void; close: () => void; counted: (n: number) => void;
}) {
  const ar = useContext(Language) === 'ar', i18nUi = useLabels();
  const T = (a: string, e: string) => (ar ? a : i18nUi(a, e));
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<Row[] | null>(null), [people, setPeople] = useState<Record<string, Person>>({});
  const [me, setMe] = useState<Person | null>(null);
  const [draft, setDraft] = useState(''), [reply, setReply] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  useEffect(() => {
    const db = supabase; if (!db) { setRows([]); return; }
    let alive = true;
    void (async () => {
      const [list, blocks] = await Promise.all([
        db.from('comments').select('id,user_id,parent_comment_id,body,created_at').eq('post_id', postId).eq('is_hidden', false).order('created_at').limit(300),
        userId ? db.from('blocks').select('blocked_id').eq('blocker_id', userId) : Promise.resolve({ data: [], error: null }),
      ]);
      if (!alive) return;
      if (list.error) { setRows([]); setError(T('تعذّر تحميل التعليقات.', 'Could not load comments.')); return; }
      const blocked = new Set(((blocks.data ?? []) as { blocked_id: string }[]).map(b => b.blocked_id));
      const found = ((list.data ?? []) as Row[]).filter(r => !blocked.has(r.user_id));
      const ids = [...new Set([...found.map(r => r.user_id), ...(userId ? [userId] : [])])];
      const profiles = ids.length ? await db.from('profiles').select('id,name,username,avatar_url').in('id', ids) : { data: [] };
      if (!alive) return;
      const map = Object.fromEntries(((profiles.data ?? []) as Person[]).map(p => [p.id, p]));
      setPeople(map); setMe(userId ? map[userId] ?? null : null); setRows(found); counted(found.length);
    })();
    return () => { alive = false; };
  }, [postId, userId, revision]);

  async function send() {
    if (!userId) { close(); login(); return; }
    const handle = reply && people[reply.user_id]?.username ? '@' + people[reply.user_id]!.username : '';
    let body = draft.trim();
    if (handle && body && !body.startsWith(handle)) body = handle + ' ' + body;
    if (!body || body === handle || body.length > 2000 || busy || !supabase) return;
    setBusy(true); setError('');
    const { error: failed } = await supabase.from('comments').insert({ user_id: userId, post_id: postId, recipe_id: null,
      ...(reply?.parent_comment_id ? { reply_to_comment_id: reply.id } : {}),
      parent_comment_id: reply ? reply.parent_comment_id ?? reply.id : null, body, content_language: ar ? 'ar' : 'en', is_hidden: false });
    setBusy(false);
    if (failed) { setError(T('تعذّر إرسال التعليق. حاول مرة أخرى.', 'Could not send the comment. Try again.')); return; }
    setDraft(''); setReply(null); setRevision(n => n + 1);
  }

  const top = (rows ?? []).filter(r => !r.parent_comment_id);
  const repliesTo = (id: string) => (rows ?? []).filter(r => r.parent_comment_id === id);
  const align = ar ? 'right' as const : 'left' as const, row = ar ? 'row-reverse' as const : 'row' as const;
  const item = (r: Row, nested: boolean) => {
    const p = people[r.user_id];
    return <View key={r.id} testID="reel-comment" style={{ flexDirection: row, gap: 10, paddingVertical: 8, [ar ? 'paddingRight' : 'paddingLeft']: nested ? 44 : 0 }}>
      <MemberAvatar name={p?.name ?? ''} url={p?.avatar_url ?? null} size={nested ? 26 : 32} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt style={{ color: muted, fontSize: 12, textAlign: align }}>{(p?.username ?? p?.name ?? '') + ' · ' + ago(r.created_at, ar)}{r.user_id === author ? ' · ' + T('صاحب المنشور', 'Author') : ''}</Txt>
        <Txt style={{ color: text, fontSize: 14, lineHeight: 20, textAlign: align }}>{r.body}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel={T('رد', 'Reply')} hitSlop={6} onPress={() => { if (!userId) { close(); login(); return; } setReply(r); }}>
          <Txt style={{ color: muted, fontSize: 12, fontWeight: '700', textAlign: align }}>{T('رد', 'Reply')}</Txt>
        </Pressable>
      </View>
    </View>;
  };

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 0, justifyContent: 'flex-end' }}>
    <Pressable accessibilityRole="button" accessibilityLabel={T('إغلاق التعليقات', 'Close comments')} onPress={close} style={{ flex: 1 }} />
    <View testID="reel-comments" style={{ height: '64%', backgroundColor: bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: Math.max(insets.bottom, 8) }}>
      <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#FFFFFF55', marginTop: 8 }} />
      <Txt style={{ color: text, fontWeight: '700', textAlign: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: line }}>{T('التعليقات', 'Comments')}</Txt>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 6 }} keyboardShouldPersistTaps="handled">
        {rows === null ? <Txt style={{ color: muted, textAlign: 'center', padding: 20 }}>…</Txt> : null}
        {rows && !rows.length && !error ? <View style={{ alignItems: 'center', padding: 30, gap: 6 }}>
          <Txt style={{ color: text, fontWeight: '700', fontSize: 17 }}>{T('لا توجد تعليقات بعد', 'No comments yet')}</Txt>
          <Txt style={{ color: muted }}>{T('ابدأ المحادثة.', 'Start the conversation.')}</Txt>
        </View> : null}
        {top.map(r => <View key={r.id}>{item(r, false)}{repliesTo(r.id).map(c => item(c, true))}</View>)}
      </ScrollView>
      {error ? <Txt accessibilityRole="alert" style={{ color: '#FF8A80FF', fontSize: 13, textAlign: 'center', paddingVertical: 4 }}>{error}</Txt> : null}
      <View style={{ flexDirection: row, justifyContent: 'space-around', paddingVertical: 6, borderTopWidth: 1, borderTopColor: line }}>
        {EMOJI.map(e => <Pressable key={e} accessibilityRole="button" accessibilityLabel={e} hitSlop={4} onPress={() => setDraft(d => d + e)}><Txt style={{ fontSize: 24 }}>{e}</Txt></Pressable>)}
      </View>
      {reply ? <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 4 }}>
        <Txt style={{ color: muted, fontSize: 12 }}>{T('الرد على ', 'Replying to ') + '@' + (people[reply.user_id]?.username ?? '')}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel={T('إلغاء الرد', 'Cancel reply')} onPress={() => setReply(null)}><Icon name="close" size={16} color={muted} /></Pressable>
      </View> : null}
      <View style={{ flexDirection: row, alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 4 }}>
        <MemberAvatar name={me?.name ?? ''} url={me?.avatar_url ?? null} size={32} />
        <TextInput testID="reel-comment-input" value={draft} onChangeText={setDraft} maxLength={2000} placeholderTextColor={muted}
          placeholder={T('أضف تعليقًا…', 'Add a comment…')} accessibilityLabel={T('أضف تعليقًا', 'Add a comment')}
          style={{ flex: 1, color: text, fontSize: 15, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: line, textAlign: align }} />
        <Pressable accessibilityRole="button" accessibilityLabel={T('إرسال التعليق', 'Post comment')} disabled={!draft.trim() || busy} onPress={() => void send()}
          style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: draft.trim() && !busy ? '#3797F0FF' : '#FFFFFF22' }}>
          <Icon name="send" size={18} color={text} />
        </Pressable>
      </View>
    </View>
  </KeyboardAvoidingView>;
}
