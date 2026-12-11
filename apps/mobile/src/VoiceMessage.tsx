import { useLabels } from './ui';
import { useContext, useEffect, useRef, useState } from 'react';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { AppState, Platform, View } from './native';
import { Action, IconButton, Language, Txt, colors, styles } from './ui';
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
export function VoicePlayback({ source, seconds, expiresAt }: { source: string; seconds: number; expiresAt?: string }) {
  const url = useContentMedia(source, expiresAt);
  return url ? <Audio key={url} url={url} seconds={seconds} /> : <Txt style={styles.muted}>…</Txt>;
}
function Audio(props: { url: string; seconds: number }) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  return <CrashGuard fallback={<Txt style={styles.muted}>{ar ? 'تعذّر تشغيل الرسالة الصوتية.' : i18nUi('تعذّر تشغيل الرسالة الصوتية.', 'Could not play this voice message.')}</Txt>}><AudioPlayer {...props} /></CrashGuard>;
}
function AudioPlayer({ url, seconds }: { url: string; seconds: number }) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const player = useAudioPlayer(url);
  const state = useAudioPlayerStatus(player);
  return <View style={[styles.row, { flexWrap: 'wrap' }]}>
    <Action compact title={state.playing ? (ar ? 'إيقاف الصوت' : i18nUi('إيقاف الصوت', 'Pause voice')) : (ar ? 'تشغيل الصوت' : i18nUi('تشغيل الصوت', 'Play voice'))} onPress={() => { if (state.playing) player.pause(); else { if (state.didJustFinish) void player.seekTo(0); player.play(); } }} />
    <Txt>{Math.ceil(seconds)} {ar ? 'ث' : i18nUi('ث', 's')}</Txt>
  </View>;
}
