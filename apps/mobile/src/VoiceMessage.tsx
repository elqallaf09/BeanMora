import { useLabels } from './ui';
import { useContext, useEffect, useRef, useState } from 'react';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { AppState, Platform, Pressable, View } from './native';
import { Icon, IconButton, Language, Txt, colors, styles } from './ui';
import { useContentMedia } from './useContentMedia';
import { CrashGuard } from './CrashGuard';

export type VoiceDraft = { uri: string; seconds: number; mime: string; extension: string };
type RecordProps = { saved: (voice: VoiceDraft) => void; disabled: boolean; onRecordingChange: (value: boolean) => void };
/** The microphone recorder is only created when the member taps record, so
 * opening a chat never touches the device's audio recorder. If the device
 * refuses to create it, the chat stays open and shows a message instead. */
export function RecordVoice(props: RecordProps) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const [armed, setArmed] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState('');
  const label = (a: string, e: string) => ar ? a : i18nUi(a, e);
  // iPhone only lets the app create a recorder once the microphone is allowed
  // and the audio session is switched to recording, so do both first.
  async function arm() {
    if (waiting || props.disabled) return;
    setWaiting(true); setProblem('');
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error('MICROPHONE');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldPlayInBackground: false });
      setArmed(true);
    } catch { setProblem(label('اسمح باستخدام الميكروفون للتسجيل.', 'Allow microphone access to record.')); }
    finally { setWaiting(false); }
  }
  if (!armed) return <View style={{ alignItems: 'center' }}>
    <IconButton name="mic" label={label('تسجيل صوتي', 'Record voice')} onPress={() => { if (!props.disabled && !waiting) void arm(); }} />
    {problem ? <Txt style={[styles.error, { fontSize: 12 }]}>{problem}</Txt> : null}
  </View>;
  return <CrashGuard fallback={<Txt style={styles.error}>{label('التسجيل الصوتي غير متاح على هذا الجهاز.', 'Voice recording is not available on this device.')}</Txt>}>
    <Recorder {...props} />
  </CrashGuard>;
}
function Recorder({ saved, disabled, onRecordingChange }: RecordProps) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(0), captured = useRef(false), alive = useRef(true), inFlight = useRef(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 150);
  const isRecording = () => { try { return recorder.isRecording; } catch { return false; } };
  const finish = async () => {
    if (captured.current || !started.current || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      if (isRecording()) await recorder.stop();
      const uri = recorder.uri;
      if (uri && alive.current) {
        const seconds = Math.min(60, Math.max(0.1, (Date.now() - started.current) / 1000));
        captured.current = true;
        const webm = Platform.OS === 'web';
        saved({ uri, seconds, mime: webm ? 'audio/webm' : 'audio/mp4', extension: webm ? 'webm' : 'm4a' });
      }
      await setAudioModeAsync({ allowsRecording: false, shouldPlayInBackground: false });
    } catch { if (alive.current) setError(ar ? 'تعذّر تجهيز التسجيل. حاول مرة أخرى.' : i18nUi('تعذّر تجهيز التسجيل. حاول مرة أخرى.', 'Could not prepare recording. Try again.')); }
    finally { inFlight.current = false; if (alive.current) setBusy(false); }
  };
  useEffect(() => { onRecordingChange(busy || state.isRecording); }, [busy, state.isRecording, onRecordingChange]);
  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener('change', status => { if (status !== 'active' && isRecording()) void finish(); });
    return () => {
      alive.current = false; listener.remove(); onRecordingChange(false);
      // By the time this runs the native recorder may already be released;
      // asking it anything then threw "Unable to find" and closed the chat.
      if (isRecording()) { try { void recorder.stop().catch(() => undefined); } catch { /* already released */ } }
      void setAudioModeAsync({ allowsRecording: false, shouldPlayInBackground: false }).catch(() => undefined);
    };
  }, [recorder]);
  useEffect(() => {
    if (!state.isRecording && !recorder.isRecording && started.current && recorder.uri && !captured.current) void finish();
  }, [state.isRecording, state.url]);
  // Tapping record mounted this recorder, so start straight away.
  useEffect(() => { void start(); }, []);
  async function start() {
    if (busy || disabled || inFlight.current) return;
    setBusy(true); setError('');
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error('MICROPHONE');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldPlayInBackground: false });
      await recorder.prepareToRecordAsync();
      captured.current = false; started.current = Date.now();
      // Leave a small container/encoder margin below the strict 60-second cap.
      recorder.record({ forDuration: 59.5 });
    } catch { setError(ar ? 'اسمح باستخدام الميكروفون للتسجيل.' : i18nUi('اسمح باستخدام الميكروفون للتسجيل.', 'Allow microphone access to record.')); }
    finally { setBusy(false); }
  }
  const secs = Math.min(60, Math.floor(state.durationMillis / 1000));
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    {state.isRecording ? <Txt style={{ color: '#C0392B', fontWeight: '700', fontSize: 13 }}>● {`0:${String(secs).padStart(2, '0')}`}</Txt> : null}
    <IconButton name={state.isRecording ? 'stop' : 'mic'} color={state.isRecording ? '#C0392B' : undefined} label={state.isRecording ? (ar ? 'إيقاف التسجيل' : i18nUi('إيقاف التسجيل', 'Stop recording')) : (ar ? 'تسجيل صوتي' : i18nUi('تسجيل صوتي', 'Record voice'))} onPress={() => { if (!disabled && !busy) void (state.isRecording ? finish() : start()); }} />
    {error ? <Txt style={[styles.error, { fontSize: 12 }]}>{error}</Txt> : null}
  </View>;
}
export function VoicePlayback({ source, seconds, expiresAt, mine = false, seed = source }: { source: string; seconds: number; expiresAt?: string; mine?: boolean; seed?: string }) {
  const url = useContentMedia(source, expiresAt);
  return url ? <Audio key={url} url={url} seconds={seconds} mine={mine} seed={seed} /> : <Waveform bars={voiceBars(seed)} share={0} mine={mine} />;
}
type PlayerProps = { url: string; seconds: number; mine: boolean; seed: string };
function Audio(props: PlayerProps) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  return <CrashGuard fallback={<Txt style={styles.muted}>{ar ? 'تعذّر تشغيل الرسالة الصوتية.' : i18nUi('تعذّر تشغيل الرسالة الصوتية.', 'Could not play this voice message.')}</Txt>}><AudioPlayer {...props} /></CrashGuard>;
}
const BARS = 28;
/** A steady, message-specific bar pattern; the voice itself is not analysed. */
export function voiceBars(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return Array.from({ length: BARS }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    const envelope = 0.55 + 0.45 * Math.sin((i / (BARS - 1)) * Math.PI);
    return Math.max(0.18, Math.min(1, ((h % 1000) / 1000) * envelope + 0.12));
  });
}
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.max(0, Math.round(s % 60))).padStart(2, '0');
function Waveform({ bars, share, mine }: { bars: number[]; share: number; mine: boolean }) {
  const played = Math.round(share * bars.length);
  const on = mine ? '#FFFFFFFF' : colors.ink, off = mine ? '#FFFFFF66' : '#3B2A2266';
  return <View pointerEvents="none" style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 30 }}>
    {bars.map((h, i) => <View key={i} style={{ width: 3, height: Math.round(6 + h * 24), borderRadius: 2, backgroundColor: i < played ? on : off }} />)}
  </View>;
}
/** Like a voice note in Instagram: a round play button, the wave filling as it plays, and the time. */
function AudioPlayer({ url, seconds, mine, seed }: PlayerProps) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const player = useAudioPlayer(url);
  const state = useAudioPlayerStatus(player);
  const total = state.duration > 0 ? state.duration : seconds;
  const share = total > 0 ? Math.min(1, state.currentTime / total) : 0;
  const showing = state.playing || state.currentTime > 0 ? Math.max(0, total - state.currentTime) : total;
  const label = state.playing ? (ar ? 'إيقاف الصوت' : i18nUi('إيقاف الصوت', 'Pause voice')) : (ar ? 'تشغيل الصوت' : i18nUi('تشغيل الصوت', 'Play voice'));
  const fg = mine ? '#FFFFFFFF' : colors.ink;
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      onPress={() => { if (state.playing) player.pause(); else { if (state.didJustFinish || share >= 1) void player.seekTo(0); player.play(); } }}
      style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: mine ? '#FFFFFF2E' : '#3B2A2214' }}>
      <Icon name={state.playing ? 'pause' : 'play'} size={18} color={fg} />
    </Pressable>
    <Waveform bars={voiceBars(seed)} share={share} mine={mine} />
    <Txt style={{ color: fg, fontSize: 13, fontVariant: ['tabular-nums'], minWidth: 32 }}>{clock(showing)}</Txt>
  </View>;
}
