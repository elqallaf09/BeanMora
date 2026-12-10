import { useLabels } from './ui';
import { useContext, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, TextInput, View } from './native';
import { catalogScope, supabase } from './client';
import { Action, Icon, Language, Txt, colors, styles } from './ui';
import { MemberAvatar } from './MemberAvatar';
import { ConfirmDialog } from "./ConfirmDialog";
import { chooseSocialMedia, MediaIcon, SocialMediaView } from './SocialMedia';
import { saveCommunityPost, uploadSocialMedia, type SocialMedia } from './core/community-social';
import { contentMediaPath } from './core/content-media';

export type EditablePost = { id: string; body: string | null; primary_media_path?: string | null; content_type?: 'topic' | 'image' | 'video'; media?: { url: string; media_type: 'image' | 'video' }[]; brew_log_id: string | null; recipe_id: string | null; roast_profile_id: string | null };
export function PostComposer({ owner, post, saved, close, name = '', avatar = null }: { owner: string; post?: EditablePost | null; saved: () => void; close: () => void; name?: string; avatar?: string | null }) {
  const i18nUi = useLabels();
  const locale = useContext(Language), ar = locale === 'ar';
  const [body, setBody] = useState(post?.body ?? ''), [media, setMedia] = useState<SocialMedia | null>(null);
  const [path, setPath] = useState(post?.primary_media_path ?? null), [type, setType] = useState<'image' | 'video' | null>(post?.content_type === 'image' || post?.content_type === 'video' ? post.content_type : null);
  const [mediaChanged, setMediaChanged] = useState(false);
  const legacyMedia = !mediaChanged && !path ? post?.media ?? [] : [];
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<"media" | "draft" | null>(null);
  const dirty = body !== (post?.body ?? "") || mediaChanged || Boolean(media);
  const id = useRef(post?.id ?? randomUUID()), sending = useRef(false);
  async function choose(kind: 'image' | 'video') {
    setBusy(true); setError('');
    try { const selected = await chooseSocialMedia(kind); if (selected) { setMedia(selected); setType(kind); setPath(null); setMediaChanged(true); } }
    catch { setError(ar ? 'اختر صورة حتى 5 MB أو فيديو MP4 / WebM حتى 15 MB.' : i18nUi('اختر صورة حتى 5 MB أو فيديو MP4 / WebM حتى 15 MB.', 'Choose a photo up to 5 MB or MP4 / WebM video up to 15 MB.')); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!supabase || sending.current) return; sending.current = true; setBusy(true); setError('');
    try {
      const nextPath = media ? await uploadSocialMedia(supabase, owner, 'post-media', media) : path;
      await saveCommunityPost(supabase, owner, { id: id.current, body, language: locale, path: nextPath, type, brewId: post?.brew_log_id ?? null, replaceMedia: !post || mediaChanged });
      if (post && mediaChanged) {
        const oldPaths = [...new Set([post.primary_media_path, ...(post.media ?? []).map(m => { const target = contentMediaPath(m.url, catalogScope); return target?.bucket === 'post-media' ? target.path : null; })].filter((p): p is string => Boolean(p && p.startsWith(owner + '/') && p !== nextPath)))];
        if (oldPaths.length) await supabase.storage.from('post-media').remove(oldPaths);
      }
      saved();
    } catch { setError(ar ? 'تعذّر حفظ المنشور. مسودتك محفوظة هنا للمحاولة مرة أخرى.' : i18nUi('تعذّر حفظ المنشور. مسودتك محفوظة هنا للمحاولة مرة أخرى.', 'Could not save post. Your draft is kept here for retry.')); }
    finally { sending.current = false; setBusy(false); }
  }
  const row = ar ? 'row-reverse' as const : 'row' as const;
  const empty = !body.trim() && !media && !path && !legacyMedia.length && !post?.recipe_id && !post?.roast_profile_id && !post?.brew_log_id;
  const publishLabel = busy ? (ar ? 'جارٍ الحفظ…' : i18nUi('جارٍ الحفظ…', 'Saving…')) : post ? (ar ? 'حفظ تعديل المنشور' : i18nUi('حفظ تعديل المنشور', 'Save post changes')) : (ar ? 'انشر التجربة' : i18nUi('انشر التجربة', 'Publish'));
  const requestClose = () => { if (busy) return; if (dirty) setConfirmation('draft'); else close(); };
  const tool = (kind: 'image' | 'video') => <Pressable key={kind} accessibilityRole="button" accessibilityLabel={kind === 'image' ? i18nUi('صورة', 'Photo') : i18nUi('فيديو', 'Video')} accessibilityState={{ disabled: busy }} disabled={busy} hitSlop={8} onPress={() => void choose(kind)} style={({ pressed }) => ({ padding: 6, opacity: busy ? 0.45 : pressed ? 0.6 : 1 })}>
    <MediaIcon type={kind} camera={false} color={colors.teal} />
  </Pressable>;
  return <Modal visible animationType="slide" onRequestClose={requestClose}>
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.paper }}>
      <KeyboardAvoidingView testID="community-composer" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={ar ? 'إغلاق المحرر' : i18nUi('إغلاق المحرر', 'Close composer')} disabled={busy} hitSlop={10} onPress={requestClose} style={{ padding: 6 }}>
            <Icon name="close" size={24} color={colors.ink} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={publishLabel} accessibilityState={{ disabled: busy || empty }} disabled={busy || empty} onPress={() => void save()} style={({ pressed }) => ({ backgroundColor: colors.teal, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8, minHeight: 38, justifyContent: 'center', opacity: busy || empty ? 0.45 : pressed ? 0.8 : 1 })}>
            <Txt style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }}>{busy ? (ar ? 'جارٍ…' : i18nUi('جارٍ…', 'Saving…')) : post ? (ar ? 'حفظ' : i18nUi('حفظ', 'Save')) : (ar ? 'نشر' : i18nUi('نشر', 'Post'))}</Txt>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }}>
          <View style={{ flexDirection: row, gap: 10, alignItems: 'flex-start' }}>
            <MemberAvatar name={name} url={avatar} size={40} />
            <TextInput accessibilityLabel={ar ? 'اكتب تجربتك' : i18nUi('اكتب تجربتك', 'Write your experience')} placeholder={ar ? 'شارك تجربتك' : i18nUi('شارك تجربتك', 'Share your experience')} placeholderTextColor={colors.muted} value={body} onChangeText={setBody} multiline autoFocus={!post} maxLength={3000} editable={!busy} style={{ flex: 1, minHeight: 120, fontSize: 18, lineHeight: 26, color: colors.ink, textAlign: ar ? 'right' : 'left', writingDirection: ar ? 'rtl' : 'ltr', textAlignVertical: 'top', paddingTop: 8 }} />
          </View>
          {media || path || legacyMedia.length ? <>
            {media || path ? <SocialMediaView source={media?.uri ?? 'storage://post-media/' + path} type={type ?? 'image'} label={ar ? 'وسائط المنشور' : i18nUi('وسائط المنشور', 'Post media')} /> : legacyMedia.map(m => <SocialMediaView key={m.url} source={m.url} type={m.media_type} label={ar ? 'وسائط المنشور' : i18nUi('وسائط المنشور', 'Post media')} />)}
            <Action compact title={ar ? 'إزالة الوسائط' : i18nUi('إزالة الوسائط', 'Remove media')} disabled={busy} onPress={() => setConfirmation("media")} />
          </> : null}
          {error ? <Txt accessibilityRole="alert" style={styles.error}>{error}</Txt> : null}
        </ScrollView>
        <View testID="media-choices" style={{ flexDirection: row, alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.line }}>
          {tool('image')}{tool('video')}
        </View>
      </KeyboardAvoidingView>
      <ConfirmDialog visible={confirmation !== null} title={confirmation === 'media' ? (ar ? 'إزالة الوسائط' : i18nUi('إزالة الوسائط', 'Remove media')) : (ar ? 'مسح المسودة' : i18nUi('مسح المسودة', 'Discard draft'))} message={confirmation === 'media' ? (ar ? 'إزالة الصورة أو الفيديو من المنشور؟' : i18nUi('إزالة الصورة أو الفيديو من المنشور؟', 'Remove the photo or video from this post?')) : (ar ? 'إغلاق المحرر ومسح التغييرات التي لم تحفظها؟' : i18nUi('إغلاق المحرر ومسح التغييرات التي لم تحفظها؟', 'Close the composer and discard unsaved changes?'))} confirmLabel={ar ? 'موافقة' : i18nUi('موافقة', 'Confirm')} busy={busy} onCancel={() => setConfirmation(null)} onConfirm={() => { if (confirmation === 'draft') close(); else { setMedia(null); setPath(null); setType(null); setMediaChanged(true); } setConfirmation(null); }} />
    </SafeAreaView>
  </Modal>;
}
