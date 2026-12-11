import { useLabels } from './ui';
import { useContext, useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from './native';
import { supabase } from './client';
import { Action, Field, Icon, IconButton, Language, Txt, colors, styles } from './ui';
import { ConfirmDialog } from './ConfirmDialog';
import { MemberAvatar } from './MemberAvatar';
import { StoryAvatar } from './StoryAvatar';
import { CrashGuard } from './CrashGuard';
import { memberDirectory, type MemberIdentity } from './core/member-social';
import { startDirect, sendDirect, editDirect, deleteDirect, type DirectConversation, type DirectMessage } from './core/community-social';
import { RecordVoice, VoicePlayback, type VoiceDraft } from './VoiceMessage';

export function DirectMessages({ owner, initialThread, onRead, recipient, sharedPost, login, openPost, openMember }: {
  initialThread?: { id: string; person: MemberIdentity } | null;
  onRead?: () => void;
  owner: string | null; recipient?: MemberIdentity | null; sharedPost?: string | null;
  login: () => void; openPost: (id: string) => void; openMember: (username: string) => void;
}) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const [threads, setThreads] = useState<DirectConversation[]>([]), [profiles, setProfiles] = useState<Record<string, MemberIdentity>>({});
  const [latest, setLatest] = useState<Record<string, Pick<DirectMessage, 'conversation_id' | 'sender_id' | 'kind' | 'body' | 'created_at'>>>({});
  const [memberMenu, setMemberMenu] = useState(false);
  const thread = useRef<ScrollView>(null);
  const [selected, setSelected] = useState<{ id: string; person: MemberIdentity } | null>(initialThread ?? null);
  const [messages, setMessages] = useState<DirectMessage[]>([]), [offset, setOffset] = useState(0), [more, setMore] = useState(false);
  const [query, setQuery] = useState(''), [people, setPeople] = useState<MemberIdentity[]>([]), [compose, setCompose] = useState(Boolean(sharedPost));
  const [body, setBody] = useState(''), [voice, setVoice] = useState<VoiceDraft | null>(null), [postToShare, setPostToShare] = useState(sharedPost ?? null);
  const [busy, setBusy] = useState(false), [allowed, setAllowed] = useState(false), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  const [recording, setRecording] = useState(false), [clock, setClock] = useState(Date.now());
  const [options, setOptions] = useState<DirectMessage | null>(null), [editing, setEditing] = useState<DirectMessage | null>(null), [editBody, setEditBody] = useState('');
  const [deleting, setDeleting] = useState<DirectMessage | null>(null), [blocking, setBlocking] = useState(false), [actionError, setActionError] = useState('');
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const alive = useRef(true), sending = useRef(false), messageAttempt = useRef<string | null>(null), opened = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const fail = () => { if (alive.current) setError(ar ? 'تعذّر إكمال العملية. قد تكون الرسائل مغلقة أو للمتابعين فقط. احتفظنا بمسودتك للمحاولة.' : i18nUi('تعذّر إكمال العملية. قد تكون الرسائل مغلقة أو للمتابعين فقط. احتفظنا بمسودتك للمحاولة.', 'Could not complete the action. Messages may be closed or restricted to followers. Your draft is kept for retry.')); };
  async function start(person: MemberIdentity) {
    if (!owner || !supabase || busy) return;
    setBusy(true); setError('');
    try {
      const id = await startDirect(supabase, owner, person.id);
      if (alive.current) { setSelected({ id, person }); setOffset(0); setMessages([]); setCompose(false); setAllowed(true); }
    } catch { fail(); } finally { if (alive.current) setBusy(false); }
  }
  useEffect(() => { if (recipient && owner && !opened.current) { opened.current = true; void start(recipient); } }, [recipient, owner]);
  useEffect(() => {
    if (!owner || !supabase || selected) return;
    let active = true;
    const db = supabase;
    async function load() {
      const { data, error: e } = await db.from('direct_conversations').select('id,user_a,user_b,created_at').order('created_at', { ascending: false }).limit(100);
      if (e) { if (active) fail(); return; }
      const rows = (data ?? []) as DirectConversation[], ids = [...new Set(rows.map(t => t.user_a === owner ? t.user_b : t.user_a))];
      const [members, recent] = await Promise.all([
        ids.length ? db.from('profiles').select('id,name,username,avatar_url,is_private').in('id', ids) : Promise.resolve({ data: [], error: null }),
        // The newest message of each chat, for the line under the name.
        rows.length ? db.from('direct_messages').select('conversation_id,sender_id,kind,body,created_at').in('conversation_id', rows.map(t => t.id)).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(300) : Promise.resolve({ data: [], error: null }),
      ]);
      const last: Record<string, Pick<DirectMessage, 'conversation_id' | 'sender_id' | 'kind' | 'body' | 'created_at'>> = {};
      for (const m of (recent.data ?? []) as DirectMessage[]) if (m.conversation_id && !last[m.conversation_id]) last[m.conversation_id] = m;
      const at = (t: DirectConversation) => Date.parse(last[t.id]?.created_at ?? t.created_at) || 0;
      if (active) { setThreads([...rows].sort((a, b) => at(b) - at(a))); setLatest(last); setProfiles(Object.fromEntries((members.data ?? []).map(p => [p.id, p as MemberIdentity]))); }
    }
    void load();
    // Keep the list fresh while it is open, like other chat apps.
    const timer = setInterval(() => { if (AppState.currentState === 'active') void load(); }, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [owner, selected, revision]);
  useEffect(() => {
    if (!owner || !supabase || (!compose && !query.trim())) return;
    let active = true;
    const timer = setTimeout(() => { void memberDirectory(supabase!, query).then(rows => { if (active) setPeople(rows.filter(p => p.id !== owner)); }).catch(fail); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, compose, owner]);
  useEffect(() => {
    if (!selected || !owner || !supabase) return;
    const db = supabase; let active = true, loading = false;
    let acknowledged = '';
    const load = async () => {
      if (loading || AppState.currentState !== 'active') return;
      loading = true;
      try {
        const [result, permission] = await Promise.all([
          db.from('direct_messages').select('id,conversation_id,sender_id,kind,body,post_id,audio_path,duration_seconds,created_at,expires_at,edited_at').eq('conversation_id', selected.id).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, offset + 49),
          db.rpc('can_direct_message', { p_recipient: selected.person.id }),
        ]);
        if (result.error) throw result.error;
        if (!active || AppState.currentState !== 'active') return;
        const items = (result.data ?? []) as DirectMessage[];
        setMessages([...items].reverse());
        setMore(items.length === offset + 50);
        setAllowed(permission.data === true);
        // A message arriving during the read must stay unread until it is displayed.
        const incoming = items.find(item => item.sender_id !== owner);
        if (incoming && incoming.id !== acknowledged) {
          const { error } = await db.from('notifications').update({ is_read: true })
            .eq('user_id', owner).eq('type', 'direct_message').eq('entity_id', selected.id)
            .eq('is_read', false).lte('created_at', incoming.created_at);
          if (active && !error) { acknowledged = incoming.id; onRead?.(); }
        }
      } catch { if (active) fail(); } finally { loading = false; }
    };
    void load(); const timer = setInterval(() => void load(), 5000);
    const listener = AppState.addEventListener('change', status => { if (status === 'active') void load(); });
    return () => { active = false; clearInterval(timer); listener.remove(); };
  }, [selected, owner, offset, revision, onRead]);
  async function send() {
    if (!owner || !supabase || !selected || sending.current || recording || !allowed) return;
    sending.current = true; setBusy(true); setError('');
    const id = messageAttempt.current ?? randomUUID(); messageAttempt.current = id;
    try {
      let path: string | null = null, seconds: number | null = null;
      if (voice) {
        const bytes = new Uint8Array(await (await fetch(voice.uri)).arrayBuffer());
        if (!bytes.length || bytes.length > 8 * 1024 * 1024 || voice.seconds > 60) throw new Error('VOICE_LIMIT');
        const mp4 = String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp';
        const mime = mp4 ? 'audio/mp4' : 'audio/webm', extension = mp4 ? 'm4a' : 'webm';
        path = `${owner}/${selected.id}/${id}.${extension}`;
        const { error: upload } = await supabase.storage.from('direct-audio').upload(path, bytes.slice().buffer, { contentType: mime, upsert: false });
        if (upload && !('statusCode' in upload && String(upload.statusCode) === '409')) throw upload;
        const verified = await supabase.functions.invoke('verify-direct-audio', { body: { path } });
        if (verified.error || !verified.data?.duration_seconds) throw verified.error ?? new Error('VOICE_VERIFY');
        seconds = verified.data.duration_seconds;
      }
      await sendDirect(supabase, owner, { id, conversation_id: selected.id, kind: voice ? 'audio' : postToShare ? 'post' : 'text', body: voice ? null : body.trim() || null, post_id: postToShare, audio_path: path, duration_seconds: seconds });
      if (alive.current) { setBody(''); setVoice(null); setPostToShare(null); messageAttempt.current = null; setRevision(n => n + 1); }
    } catch { fail(); } finally { sending.current = false; if (alive.current) setBusy(false); }
  }
  async function changeMessage(action: () => Promise<void>, done: () => void) {
    if (busy) return;
    setBusy(true); setActionError('');
    try { await action(); if (alive.current) { done(); setRevision(n => n + 1); } }
    catch { if (alive.current) setActionError(ar ? 'تعذّر إكمال الإجراء. حاول مرة أخرى؛ قد تكون الرسالة انتهت.' : i18nUi('تعذّر إكمال الإجراء. حاول مرة أخرى؛ قد تكون الرسالة انتهت.', 'Could not complete this action. Try again; the message may have expired.')); }
    finally { if (alive.current) setBusy(false); }
  }
  const dialogs = (
    <Modal transparent visible={Boolean(options || editing || deleting || blocking || memberMenu)} animationType="fade" onRequestClose={() => { if (!busy) { setOptions(null); setEditing(null); setDeleting(null); setBlocking(false); setMemberMenu(false); } }}>
      <View style={{ flex: 1 }}>
      {options ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#0008' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={ar ? 'إغلاق الخيارات' : i18nUi('إغلاق الخيارات', 'Close options')} style={StyleSheet.absoluteFill} onPress={() => setOptions(null)} />
        <View testID="message-options" accessibilityViewIsModal style={{ width: '100%', maxWidth: 310, borderRadius: 18, backgroundColor: colors.paper, padding: 14, gap: 8 }}>
          <Txt heading style={{ fontSize: 17, fontWeight: '700' }}>{ar ? 'خيارات الرسالة' : i18nUi('خيارات الرسالة', 'Message options')}</Txt>
          {options?.sender_id === owner ? <>
            {options.kind !== 'audio' ? <Action compact title={ar ? 'تعديل الرسالة' : i18nUi('تعديل الرسالة', 'Edit message')} onPress={() => { setEditing(options); setEditBody(options.body ?? ''); setOptions(null); }} /> : null}
            <Action compact title={ar ? 'حذف الرسالة' : i18nUi('حذف الرسالة', 'Delete message')} onPress={() => { setDeleting(options); setOptions(null); }} />
          </> : null}
          <Action compact title={ar ? 'حظر الحساب' : i18nUi('حظر الحساب', 'Block member')} onPress={() => { setOptions(null); setBlocking(true); }} />
          <Action compact title={ar ? 'إلغاء' : i18nUi('إلغاء', 'Cancel')} onPress={() => setOptions(null)} />
        </View>
      </View> : null}
      {memberMenu && selected ? <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={ar ? 'إغلاق الخيارات' : i18nUi('إغلاق الخيارات', 'Close options')} style={StyleSheet.absoluteFill} onPress={() => setMemberMenu(false)} />
        <View accessibilityViewIsModal style={{ borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: colors.paper, padding: 16, paddingBottom: 30, gap: 8 }}>
          <Action compact title={ar ? 'عرض الملف الشخصي' : i18nUi('عرض الملف الشخصي', 'View profile')} onPress={() => { setMemberMenu(false); openMember(selected.person.username); }} />
          <Action compact title={ar ? 'حظر هذا الحساب' : i18nUi('حظر هذا الحساب', 'Block this member')} disabled={busy} onPress={() => { setMemberMenu(false); setActionError(''); setBlocking(true); }} />
          <Action compact title={ar ? 'إلغاء' : i18nUi('إلغاء', 'Cancel')} onPress={() => setMemberMenu(false)} />
        </View>
      </View> : null}
      {editing ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#0008' }}><View testID="message-editor" accessibilityViewIsModal style={{ width: '100%', maxWidth: 360, padding: 18, borderRadius: 18, gap: 10, backgroundColor: colors.paper }}>
        <Field label={ar ? 'تعديل الرسالة' : i18nUi('تعديل الرسالة', 'Edit message text')} value={editBody} onChangeText={setEditBody} multiline maxLength={3000} editable={!busy} />
        {actionError ? <Txt accessibilityRole="alert" style={styles.error}>{actionError}</Txt> : null}
        <Action selected title={ar ? 'حفظ التعديل' : i18nUi('حفظ التعديل', 'Save message changes')} disabled={busy || (editing?.kind === 'text' && !editBody.trim()) || Boolean(editing && Date.parse(editing.expires_at) <= clock)} onPress={() => { if (supabase && editing) void changeMessage(() => editDirect(supabase!, owner!, editing, editBody), () => setEditing(null)); }} />
        <Action compact title={ar ? 'إلغاء التعديل' : i18nUi('إلغاء التعديل', 'Cancel edit')} disabled={busy} onPress={() => setEditing(null)} />
      </View></View> : null}
      <ConfirmDialog inline visible={Boolean(deleting)} title={ar ? 'حذف الرسالة' : i18nUi('حذف الرسالة', 'Delete message')} message={ar ? 'حذف رسالتك من المحادثة لدى الطرفين؟' : i18nUi('حذف رسالتك من المحادثة لدى الطرفين؟', 'Delete your message for both participants?')} confirmLabel={ar ? 'تأكيد حذف الرسالة' : i18nUi('تأكيد حذف الرسالة', 'Confirm delete message')} busy={busy} error={actionError} onCancel={() => setDeleting(null)} onConfirm={() => { if (supabase && deleting) void changeMessage(() => deleteDirect(supabase!, owner!, deleting), () => { setMessages(rows => rows.filter(m => m.id !== deleting.id)); setDeleting(null); }); }} />
      <ConfirmDialog inline visible={blocking} title={ar ? 'حظر الحساب' : i18nUi('حظر الحساب', 'Block member')} message={ar ? 'حظر هذا الحساب ومنع الرسائل الجديدة بينكما؟ يمكنك إلغاء الحظر من الإعدادات.' : i18nUi('حظر هذا الحساب ومنع الرسائل الجديدة بينكما؟ يمكنك إلغاء الحظر من الإعدادات.', 'Block this member and stop new messages between you? You can unblock in Settings.')} confirmLabel={ar ? 'تأكيد الحظر' : i18nUi('تأكيد الحظر', 'Confirm block')} busy={busy} error={actionError} onCancel={() => setBlocking(false)} onConfirm={() => { if (!supabase || !selected) return; void changeMessage(async () => { const write = await supabase!.from('blocks').upsert({ blocker_id: owner, blocked_id: selected.person.id }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true }); if (write.error) throw write.error; const result = await supabase!.from('blocks').select('blocked_id').eq('blocker_id', owner).eq('blocked_id', selected.person.id).maybeSingle(); if (result.error || result.data?.blocked_id !== selected.person.id) throw result.error ?? new Error('BLOCK_FAILED'); }, () => { setAllowed(false); setBlocking(false); }); }} />
      </View>
    </Modal>
  );
  const T = (a: string, e: string) => ar ? a : i18nUi(a, e);
  if (!owner) return <View style={{ padding: 18, gap: 12 }}><Txt>{T('سجّل دخولك لفتح الرسائل الخاصة.', 'Sign in to open private messages.')}</Txt><Action title={T('تسجيل الدخول', 'Sign in')} onPress={login} /></View>;
  const close = () => { setSelected(null); setCompose(false); setBody(''); setVoice(null); messageAttempt.current = null; setError(''); };
  const preview = (id: string) => {
    const m = latest[id];
    if (!m) return T('ابدأ المحادثة', 'Start the conversation');
    const text = m.kind === 'audio' ? T('رسالة صوتية', 'Voice message') : m.kind === 'post' ? T('شارك منشورًا', 'Shared a post') : (m.body ?? '').replace(/\s+/g, ' ');
    return (m.sender_id === owner ? T('أنت: ', 'You: ') : '') + text;
  };
  const since = (iso?: string) => {
    if (!iso) return '';
    const mins = Math.max(0, Math.floor((clock - Date.parse(iso)) / 60000));
    if (mins < 1) return T('الآن', 'now');
    if (mins < 60) return mins + T(' د', 'm');
    return Math.floor(mins / 60) + T(' س', 'h');
  };
  const searching = compose || Boolean(query.trim());
  const shown = threads.filter(t => { const p = profiles[t.user_a === owner ? t.user_b : t.user_a]; if (!p) return false; const q = query.trim().toLowerCase(); return !q || p.name.toLowerCase().includes(q) || p.username.toLowerCase().includes(q); });
  const errorLine = error ? <Txt accessibilityRole="alert" style={[styles.error, { paddingHorizontal: 18 }]}>{error}</Txt> : null;
  if (!selected) return <ScrollView testID="direct-messages" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: 14, gap: 4, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 10 }}>
      <Txt heading style={{ flex: 1, fontSize: 24, lineHeight: 38, fontWeight: '700', color: colors.ink }}>{T('الرسائل', 'Messages')}</Txt>
      <IconButton name="compose" label={T('رسالة جديدة', 'New message')} selected={compose} onPress={() => { setCompose(c => !c); setQuery(''); setError(''); }} />
    </View>
    <View style={{ marginHorizontal: 18, marginVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 44, borderRadius: 22, backgroundColor: colors.chip }}>
      <View style={{ flexShrink: 0 }}><Icon name="search" size={18} color={colors.muted} /></View>
      <TextInput accessibilityLabel={T('ابحث عن شخص', 'Find a member')} placeholder={T('ابحث عن شخص', 'Find a member')} placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} autoFocus={compose && !query}
        style={{ flex: 1, minWidth: 0, width: '100%', fontSize: 16, color: colors.ink, textAlign: ar ? 'right' : 'left', paddingVertical: 0 }} />
      {query ? <IconButton name="close" size={16} label={T('مسح البحث', 'Clear search')} onPress={() => setQuery('')} /> : null}
    </View>
    {errorLine}
    {postToShare ? <Txt style={[styles.muted, { paddingHorizontal: 18 }]}>{T('اختر الشخص لمشاركة المنشور معه.', 'Choose someone to share this post with.')}</Txt> : null}
    {!compose ? shown.map(t => { const person = profiles[t.user_a === owner ? t.user_b : t.user_a]!; const m = latest[t.id], fresh = m && m.sender_id !== owner;
      return <Row key={t.id} person={person} line={preview(t.id) + (m ? ' · ' + since(m.created_at) : '')} strong={Boolean(fresh)} press={() => { setSelected({ id: t.id, person }); setMessages([]); setOffset(0); setError(''); setQuery(''); }} />; }) : null}
    {searching ? <>
      {query.trim() || compose ? <Txt style={{ paddingHorizontal: 18, paddingTop: 10, fontWeight: '700', color: colors.ink }}>{T('أشخاص', 'People')}</Txt> : null}
      {people.filter(p => compose || !shown.some(t => (t.user_a === owner ? t.user_b : t.user_a) === p.id)).map(person => <Row key={person.id} person={person} line={'\u200E@' + person.username} press={() => void start(person)} />)}
      {!people.length ? <Txt style={[styles.muted, { paddingHorizontal: 18 }]}>{T('لم نجد حسابات.', 'No accounts found.')}</Txt> : null}
    </> : null}
    {!searching && !threads.length ? <View style={{ alignItems: 'center', gap: 10, padding: 30 }}>
      <Icon name="comment" size={40} color={colors.muted} />
      <Txt style={{ fontWeight: '700', color: colors.ink }}>{T('لا توجد لديك محادثات بعد.', 'No conversations yet.')}</Txt>
      <Action compact selected title={T('ابدأ محادثة', 'Start a chat')} onPress={() => setCompose(true)} />
    </View> : null}
    <Txt style={[styles.muted, { fontSize: 12, textAlign: 'center', paddingHorizontal: 24, paddingTop: 14 }]}>{T('كل رسالة تختفي بعد ٢٤ ساعة من إرسالها، بما فيها الصوت والمنشورات المشاركة.', 'Every message disappears 24 hours after sending, including voice and shared posts.')}</Txt>
    {dialogs}
  </ScrollView>;
  const visible = messages.filter(message => Date.parse(message.expires_at) > clock);
  const canSend = !busy && !recording && Boolean(body.trim() || voice || postToShare);
  return <KeyboardAvoidingView testID="direct-messages" behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={110} style={{ flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
    <CrashGuard key={selected.id} fallback={<Txt style={[styles.error, { padding: 18 }]}>{T('تعذّر فتح هذه المحادثة. ارجع وحاول مرة أخرى.', 'Could not open this chat. Go back and try again.')}</Txt>}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
      <IconButton name="back" label={T('رجوع للرسائل', 'Back to messages')} onPress={close} />
      <StoryAvatar member={selected.person} owner={owner} size={38} />
      <Pressable accessibilityRole="button" accessibilityLabel={selected.person.name + ' @' + selected.person.username} onPress={() => openMember(selected.person.username)} style={{ flex: 1, minWidth: 0 }}>
        <Txt numberOfLines={1} style={{ fontWeight: '700', fontSize: 16, color: colors.ink }}>{selected.person.name}</Txt>
        <Txt numberOfLines={1} style={{ fontSize: 12, color: colors.muted }}>{'\u200E@' + selected.person.username}</Txt>
      </Pressable>
      <IconButton name="more" label={T('خيارات الحساب', 'Member options')} onPress={() => { setActionError(''); setMemberMenu(true); }} />
    </View>
    <ScrollView ref={thread} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" onContentSizeChange={() => thread.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ padding: 14, gap: 3, flexGrow: 1, justifyContent: 'flex-end' }}>
      {more ? <View style={{ alignItems: 'center' }}><Action compact title={T('رسائل أقدم', 'Older messages')} onPress={() => setOffset(n => n + 50)} /></View> : null}
      {!visible.length ? <View style={{ alignItems: 'center', gap: 8, paddingVertical: 30 }}>
        <MemberAvatar name={selected.person.name} url={selected.person.avatar_url} size={72} />
        <Txt style={{ fontWeight: '700', fontSize: 17, color: colors.ink }}>{selected.person.name}</Txt>
        <Txt style={styles.muted}>{T('قل مرحبًا 👋', 'Say hello 👋')}</Txt>
      </View> : null}
      {visible.map((message, index) => {
        const mine = message.sender_id === owner;
        const prev = visible[index - 1], next = visible[index + 1];
        const at = new Date(message.created_at).getTime();
        // Like Instagram: a centred time only when the conversation picks up again.
        const gap = !prev || at - new Date(prev.created_at).getTime() > 15 * 60_000;
        const lastOfRun = !next || next.sender_id !== message.sender_id || new Date(next.created_at).getTime() - at > 15 * 60_000;
        const openOptions = () => { setOptions(message); setActionError(''); };
        const voice = message.kind === 'audio' && message.audio_path;
        return <View key={message.id}>
          {gap ? <Txt style={{ alignSelf: 'center', color: colors.muted, fontSize: 12, marginVertical: 10 }}>{chatTime(message.created_at, ar)}</Txt> : null}
          <View testID={'direct-message-' + message.id} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', marginBottom: lastOfRun ? 6 : 0 }}>
            {!mine ? (lastOfRun ? <MemberAvatar name={selected.person.name} url={selected.person.avatar_url} size={28} /> : <View style={{ width: 28 }} />) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={T('خيارات الرسالة', 'Message options')} accessibilityHint={message.body ?? undefined}
              delayLongPress={350} onLongPress={openOptions} onPress={Platform.OS === 'web' ? openOptions : undefined}
              style={{ flexShrink: 1, paddingVertical: voice ? 8 : 10, paddingHorizontal: voice ? 10 : 15, gap: 4, borderRadius: 22, backgroundColor: mine ? colors.teal : colors.chip }}>
              {message.body ? <Txt style={{ color: mine ? '#FFFFFFFF' : colors.ink, fontSize: 16, lineHeight: 22 }}>{message.body}</Txt> : null}
              {message.kind === 'post' ? (message.post_id ? <Action compact title={T('فتح المنشور', 'Open shared post')} onPress={() => openPost(message.post_id!)} /> : <Txt style={{ color: mine ? '#FFFFFFCC' : colors.muted }}>{T('تم حذف المنشور.', 'Post was deleted.')}</Txt>) : null}
              {voice ? <VoicePlayback source={'storage://direct-audio/' + message.audio_path} seconds={message.duration_seconds ?? 0} expiresAt={message.expires_at} mine={mine} seed={message.id} /> : null}
            </Pressable>
          </View>
          {message.edited_at ? <Txt style={{ alignSelf: mine ? 'flex-end' : 'flex-start', marginHorizontal: mine ? 6 : 42, color: colors.muted, fontSize: 11 }}>{T('معدّلة', 'Edited')}</Txt> : null}
        </View>; })}
    </ScrollView>
    {errorLine}
    {allowed ? <View style={{ paddingHorizontal: 10, paddingTop: 6, paddingBottom: 10, gap: 6 }}>
      {postToShare ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: colors.chip }}>
        <Icon name="share" size={16} color={colors.teal} /><Txt style={{ flex: 1, color: colors.ink }}>{T('منشور للمشاركة', 'Post to share')}</Txt>
        <IconButton name="close" size={16} label={T('إلغاء مشاركة المنشور', 'Remove shared post')} onPress={() => { setPostToShare(null); messageAttempt.current = null; }} />
      </View> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 48, paddingHorizontal: 6, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper }}>
        {voice ? <>
          <IconButton name="trash" size={19} label={T('حذف التسجيل', 'Discard recording')} onPress={() => { if (!busy) { setVoice(null); messageAttempt.current = null; } }} />
          <View style={{ flex: 1 }}><VoicePlayback source={voice.uri} seconds={voice.seconds} /></View>
        </> : <>
          {!postToShare ? <RecordVoice key={selected.id} disabled={busy} onRecordingChange={setRecording} saved={draft => { setVoice(draft); setBody(''); messageAttempt.current = null; }} /> : null}
          <TextInput accessibilityLabel={T('رسالتك', 'Your message')} placeholder={T('اكتب رسالة…', 'Message…')} placeholderTextColor={colors.muted} value={body} onChangeText={text => { setBody(text); messageAttempt.current = null; }} maxLength={3000} multiline editable={!busy && !recording}
            style={{ flex: 1, minWidth: 0, maxHeight: 120, fontSize: 16, color: colors.ink, textAlign: ar ? 'right' : 'left', paddingVertical: 10, paddingHorizontal: 6 }} />
        </>}
        <Pressable accessibilityRole="button" accessibilityLabel={busy ? T('جارٍ الإرسال…', 'Sending…') : T('إرسال الرسالة', 'Send message')} accessibilityState={{ disabled: !canSend }} disabled={!canSend} onPress={() => void send()}
          style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: canSend ? colors.teal : colors.chip }}>
          <Icon name="send" size={19} color={canSend ? '#FFFFFFFF' : colors.muted} />
        </Pressable>
      </View>
    </View> : <Txt style={[styles.muted, { textAlign: 'center', padding: 14 }]}>{T('الرسائل لهذا الحساب مغلقة أو متاحة لمتابعيه فقط.', 'Messages are closed or available only to this account’s followers.')}</Txt>}
    </CrashGuard>
    {dialogs}
  </KeyboardAvoidingView>;
}
function Row({ person, line, strong, press }: { person: MemberIdentity; line: string; strong?: boolean; press: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={person.name + ' @' + person.username} onPress={press}
    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 9, opacity: pressed ? 0.6 : 1 })}>
    <MemberAvatar name={person.name} url={person.avatar_url} size={54} />
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Txt numberOfLines={1} style={{ fontSize: 16, fontWeight: strong ? '800' : '600', color: colors.ink }}>{person.name}</Txt>
      <Txt numberOfLines={1} style={{ fontSize: 14, color: strong ? colors.ink : colors.muted, fontWeight: strong ? '700' : '400' }}>{line}</Txt>
    </View>
    {strong ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.teal }} /> : null}
  </Pressable>;
}

/** "9:12 PM" today, "Mon 5:30 PM" this week, a date before that. */
function chatTime(iso: string, ar: boolean) {
  const d = new Date(iso), now = new Date(), locale = ar ? 'ar-KW-u-nu-latn' : 'en';
  const time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  const days = (now.getTime() - d.getTime()) / 86_400_000;
  if (days < 7) return d.toLocaleDateString(locale, { weekday: 'short' }) + ' ' + time;
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }) + ' ' + time;
}
