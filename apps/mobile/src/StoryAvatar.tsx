import { useContext, useEffect, useState } from 'react';
import { Pressable, View } from './native';
import { supabase } from './client';
import { Language, colors, useLabels } from './ui';
import { MemberAvatar } from './MemberAvatar';
import { StoryViewer } from './StoryViewer';
import { ConfirmDialog } from './ConfirmDialog';
import type { CoffeeStory } from './core/community-social';
import type { MemberIdentity } from './core/member-social';

/** A member's photo that shows a ring while they have a live story; pressing
 * it plays their stories, the same as the story row in BeanMora. Who may see
 * them is decided by the database (profile privacy and story audience). */
export function StoryAvatar({ member, owner, size = 40 }: { member: Pick<MemberIdentity, 'id' | 'name' | 'username' | 'avatar_url'>; owner: string | null; size?: number }) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const [stories, setStories] = useState<CoffeeStory[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<CoffeeStory | null>(null);
  const [reporting, setReporting] = useState<CoffeeStory | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!supabase) return; let alive = true;
    void supabase.from('coffee_stories').select('*').eq('user_id', member.id).eq('status', 'approved')
      .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: true }).limit(20)
      .then(({ data, error }) => { if (alive && !error) setStories((data ?? []) as CoffeeStory[]); });
    return () => { alive = false; };
  }, [member.id, owner, revision]);
  const live = stories.filter(s => s.expires_at && Date.parse(s.expires_at) > Date.now());
  const avatar = <MemberAvatar name={member.name} url={member.avatar_url} size={size} />;
  if (!live.length) return avatar;
  const profiles = { [member.id]: { ...member, is_private: false } as MemberIdentity };
  async function remove() {
    if (!supabase || !owner || !removing || busy) return;
    setBusy(true);
    const { error } = await supabase.from('coffee_stories').delete().eq('id', removing.id).eq('user_id', owner);
    if (!error) await supabase.storage.from('coffee-stories').remove([removing.media_path]);
    setBusy(false); setRemoving(null); setOpen(false); setRevision(n => n + 1);
  }
  async function report() {
    if (!supabase || !owner || !reporting || busy) return;
    setBusy(true);
    await supabase.from('reports').insert({ reporter_id: owner, target_type: 'story', target_id: reporting.id, reason: 'off_topic' });
    setBusy(false); setReporting(null);
  }
  const dialogs = <>
    <ConfirmDialog inline={open} visible={Boolean(removing)} title={ar ? 'حذف القصة' : i18nUi('حذف القصة', 'Delete story')} message={ar ? 'تأكيد حذف هذه القصة؟' : i18nUi('تأكيد حذف هذه القصة؟', 'Delete this story?')} confirmLabel={ar ? 'تأكيد حذف القصة' : i18nUi('تأكيد حذف القصة', 'Confirm delete story')} busy={busy} onCancel={() => setRemoving(null)} onConfirm={() => void remove()} />
    <ConfirmDialog inline={open} visible={Boolean(reporting)} title={ar ? 'بلاغ عن القصة' : i18nUi('بلاغ عن القصة', 'Report story')} message={ar ? 'إرسال بلاغ أن القصة خارج موضوع القهوة؟' : i18nUi('إرسال بلاغ أن القصة خارج موضوع القهوة؟', 'Report this story as off-topic for coffee?')} confirmLabel={ar ? 'إرسال البلاغ' : i18nUi('إرسال البلاغ', 'Send report')} busy={busy} onCancel={() => setReporting(null)} onConfirm={() => void report()} />
  </>;
  return <>
    <Pressable testID={'story-avatar-' + member.id} accessibilityRole="button" accessibilityLabel={(ar ? 'قصة ' : i18nUi('قصة ', 'Story by ')) + member.name} onPress={() => setOpen(true)}>
      <View style={{ borderWidth: 2, borderColor: colors.teal, borderRadius: size / 2 + 5, padding: 2 }}>{avatar}</View>
    </Pressable>
    {open ? <StoryViewer key={live[0].id} stories={live} initialId={live[0].id} profiles={profiles} owner={owner} close={() => setOpen(false)}
      remove={setRemoving} report={setReporting} busy={busy} suspended={Boolean(removing || reporting)} overlay={dialogs} /> : dialogs}
  </>;
}
