import { useLabels } from './ui';
import { useContext, useEffect, useState } from 'react';
import { View } from './native';
import { supabase } from './client';
import { Action, Language, Txt, styles } from './ui';
import { TabRail } from './TabRail';
import { directAudience, saveDirectAudience, type DirectAudience } from './core/community-social';
import { StoryModeration } from './CoffeeStories';

type StoryAudience = 'everyone' | 'followers';

/** Who sees my stories; the database enforces it for every viewer. */
function StoryAudienceSetting({ owner }: { owner: string }) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const [value, setValue] = useState<StoryAudience | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    if (!supabase) return; let active = true;
    void supabase.from('profiles').select('story_audience').eq('id', owner).single().then(({ data, error: readError }) => {
      if (!active) return;
      if (readError) setError(ar ? 'تعذّر تحميل الإعداد.' : i18nUi('تعذّر تحميل الإعداد.', 'Could not load this setting.'));
      else setValue((data as { story_audience?: StoryAudience } | null)?.story_audience === 'followers' ? 'followers' : 'everyone');
    });
    return () => { active = false; };
  }, [owner]);
  async function save(next: StoryAudience) {
    if (!supabase || busy || next === value) return;
    const previous = value; setBusy(true); setError(''); setValue(next);
    const { error: saveError } = await supabase.from('profiles').update({ story_audience: next }).eq('id', owner);
    if (saveError) { setValue(previous); setError(ar ? 'تعذّر حفظ الإعداد. حاول مرة أخرى.' : i18nUi('تعذّر حفظ الإعداد. حاول مرة أخرى.', 'Could not save this setting. Try again.')); }
    setBusy(false);
  }
  return <View testID="settings-story-audience" style={{ gap: 8 }}>
    <Txt heading style={{ fontWeight: '700' }}>{ar ? 'من يشاهد قصتي؟' : i18nUi('من يشاهد قصتي؟', 'Who can see my story?')}</Txt>
    {value ? <TabRail equal value={value} items={[{ id: 'everyone', label: ar ? 'الجميع' : i18nUi('الجميع', 'Everyone') }, { id: 'followers', label: ar ? 'المتابعون فقط' : i18nUi('المتابعون فقط', 'Followers only') }]} onChange={id => void save(id as StoryAudience)} /> : null}
    <Txt style={styles.muted}>{ar ? 'المتابعون فقط: من يتابعك وتم قبوله. يطبّق على قصصك الحالية والجديدة.' : i18nUi('المتابعون فقط: من يتابعك وتم قبوله. يطبّق على قصصك الحالية والجديدة.', 'Followers only: people who follow you and were accepted. Applies to your current and new stories.')}</Txt>
    {error ? <Txt accessibilityRole="alert" style={styles.error}>{error}</Txt> : null}
  </View>;
}

export function SettingsSocial({ owner }: { owner: string }) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const [audience, setAudience] = useState<DirectAudience>('everyone'), [busy, setBusy] = useState(false), [error, setError] = useState(''), [blocks, setBlocks] = useState<{ id: string; name: string }[]>([]), [revision, setRevision] = useState(0);
  useEffect(() => { if (!supabase) return; let active = true; const db = supabase;
    void (async () => { const value = await directAudience(db, owner); const blocked = await db.from('blocks').select('blocked_id').eq('blocker_id', owner); if (blocked.error) throw blocked.error; const ids = (blocked.data ?? []).map(b => b.blocked_id); const profiles = ids.length ? await db.from('profiles').select('id,name').in('id', ids) : { data: [] }; if (active) { setAudience(value); setBlocks(profiles.data ?? []); } })().catch(() => { if (active) setError(ar ? 'تعذّر تحميل إعدادات الرسائل.' : i18nUi('تعذّر تحميل إعدادات الرسائل.', 'Could not load message settings.')); });
    return () => { active = false; };
  }, [owner, revision, ar, i18nUi]);
  async function save(value: DirectAudience) { if (!supabase || busy) return; setBusy(true); setError(''); try { await saveDirectAudience(supabase, owner, value); setAudience(value); } catch { setError(ar ? 'تعذّر حفظ الإعداد. حاول مرة أخرى.' : i18nUi('تعذّر حفظ الإعداد. حاول مرة أخرى.', 'Could not save setting. Try again.')); } finally { setBusy(false); } }
  return <View testID="settings-social" style={[styles.card, { padding: 16, gap: 12 }]}>
    <Txt heading style={{ fontWeight: '700' }}>{ar ? 'من يمكنه مراسلتك؟' : i18nUi('من يمكنه مراسلتك؟', 'Who can message you?')}</Txt>
    <TabRail testID="settings-direct-audience" equal value={audience} items={[{ id: 'everyone', label: ar ? 'الجميع' : i18nUi('الجميع', 'Everyone') }, { id: 'followers', label: ar ? 'المتابعون' : i18nUi('المتابعون', 'Followers') }, { id: 'off', label: ar ? 'مغلقة' : i18nUi('مغلقة', 'Off') }]} onChange={value => { if (!busy) void save(value as DirectAudience); }} />
    <Txt style={styles.muted}>{ar ? 'المتابعون: الأشخاص الذين يتابعونك وتم قبولهم. إغلاق الرسائل يمنع الرسائل الجديدة. كل رسالة تختفي بعد ٢٤ ساعة من إرسالها.' : i18nUi('المتابعون: الأشخاص الذين يتابعونك وتم قبولهم. إغلاق الرسائل يمنع الرسائل الجديدة. كل رسالة تختفي بعد ٢٤ ساعة من إرسالها.', 'Followers means people following you whose requests are accepted. Turning messages off stops new messages. Each message expires 24 hours after sending.')}</Txt>
    {error ? <Txt accessibilityRole="alert" style={styles.error}>{error}</Txt> : null}
    {blocks.map(person => <Action key={person.id} compact title={(ar ? 'إلغاء حظر ' : i18nUi('إلغاء حظر ', 'Unblock ')) + person.name} onPress={() => { if (!supabase) return; void supabase.from('blocks').delete().eq('blocker_id', owner).eq('blocked_id', person.id).then(result => { if (result.error) setError(ar ? 'تعذّر إلغاء الحظر.' : i18nUi('تعذّر إلغاء الحظر.', 'Could not unblock.')); else setRevision(n => n + 1); }); }} />)}
    <StoryAudienceSetting owner={owner} />
    <StoryModeration key={owner} owner={owner} />
  </View>;
}
