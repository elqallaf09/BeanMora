import { useContext, useEffect, useRef } from 'react';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { Animated, Easing, View } from './native';
import { formatTime } from './manualBrew';
import { pourState, type Pour } from './brewAnimationModel';
export { animationKind } from './brewAnimationModel';
import { Language, Txt, useLabels } from './ui';

function useLoop(active: boolean, ms: number, delay = 0) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) { value.stopAnimation(); value.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(delay),
      Animated.timing(value, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [active, ms, delay, value]);
  return value;
}

function Drop({ active, x, top, fall, delay = 0, color = '#7A3E22FF', width = 5 }: { active: boolean; x: number; top: number; fall: number; delay?: number; color?: string; width?: number }) {
  const t = useLoop(active, 620, delay);
  if (!active) return null;
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left: x, top, width, height: 12, borderRadius: 3, backgroundColor: color,
    opacity: t.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0.25] }),
    transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, fall] }) }] }} />;
}

/** The brew timer drawn as the brew itself: an espresso cup filling under the
 * portafilter, or a dripper with the kettle pouring each of the recipe's pours. */
export function BrewAnimation({ kind, seconds, running, target, pours, water, yieldGrams }: {
  kind: 'espresso' | 'pour'; seconds: number; running: boolean; target: number | null;
  pours: Pour[]; water: number | null; yieldGrams: number | null;
}) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const T = (a: string, e: string) => (ar ? a : i18nUi(a, e));
  if (kind === 'espresso') {
    const goal = target ?? 30, pre = Math.min(6, goal / 5);
    const flow = seconds > pre ? Math.min(1, (seconds - pre) / (goal - pre)) : 0;
    const flowing = running && seconds > pre && seconds < goal + 8;
    const phase = seconds === 0 ? T('جاهز', 'Ready') : seconds <= pre ? T('التشبع المسبق', 'Pre-infusion')
      : seconds < goal - 5 ? T('الاستخلاص', 'Extraction') : seconds <= goal ? T('نافذة الهدف', 'Target window') : T('تجاوز الوقت الإرشادي', 'Past the guide time');
    const liquidTop = 204 - flow * 70;
    return <View testID="brew-animation" style={{ alignItems: 'center', gap: 4 }}>
      <View style={{ width: 200, height: 200 }}>
        <Svg width={200} height={200} viewBox="25 40 200 200">
          <Rect x={75} y={52} width={100} height={16} rx={5} fill="#2A1A12" />
          <Rect x={160} y={56} width={52} height={8} rx={4} fill="#2A1A12" />
          <Path d="M95 68h60l-6 12h-48z" fill="#4A2E22" />
          <Rect x={112} y={80} width={6} height={8} rx={2} fill="#6B4434" />
          <Rect x={132} y={80} width={6} height={8} rx={2} fill="#6B4434" />
          <Defs><ClipPath id="bm-cup"><Path d="M90 120h70l-6 75q-1 9-10 9h-38q-9 0-10-9z" /></ClipPath></Defs>
          <Path d="M88 118h74l-6 78q-1 10-11 10h-40q-10 0-11-10z" fill="#FFFFFF1A" stroke="#FFFFFF59" strokeWidth={2} />
          <G clipPath="url(#bm-cup)">
            <Rect x={80} y={liquidTop} width={90} height={120} fill="#5B2E1A" />
            <Rect x={80} y={liquidTop} width={90} height={7} fill="#C8894C" />
          </G>
          <Path d="M162 140q18 0 18 18t-18 18" fill="none" stroke="#FFFFFF59" strokeWidth={3} />
        </Svg>
        <Drop active={flowing} x={87} top={48} fall={95} />
        <Drop active={flowing} x={107} top={48} fall={95} delay={310} />
      </View>
      <Txt style={{ color: '#FFFFFFFF', fontWeight: '700', textAlign: 'center' }}>{phase}</Txt>
      {yieldGrams ? <Txt style={{ color: '#EADFD2FF', fontSize: 12, textAlign: 'center' }}>{T('في الكوب تقريبًا: ', 'In the cup, about: ') + Math.round(flow * yieldGrams) + ' / ' + yieldGrams + ' g'}</Txt> : null}
    </View>;
  }
  const state = pourState(pours, water, target, seconds);
  const pouring = running && state.current !== null;
  const done = target ? seconds >= target : false;
  const drained = Math.min(state.poured, Math.max(0, seconds - 8) * (state.total / Math.max(60, (target ?? 180) - 10)));
  const inCone = Math.max(0, state.poured - drained);
  const share = state.total ? state.poured / state.total : 0;
  const bedTop = 170 - share * 40;
  const waterH = state.total ? Math.min(64, (inCone / state.total) * 140) : 0;
  const cupTop = 260 - (state.total ? Math.min(1, drained / state.total) : 0) * 56;
  const pourName = (p: Pour) => p.bloom ? T('التزهير', 'Bloom') : T('صبة ', 'Pour ') + p.number;
  let title = T('جاهز', 'Ready'), line = state.timed.length ? T('ابدأ مع أول صبة', 'Start with the first pour') : '';
  if (state.current !== null && state.current >= 0) {
    const p = state.timed[state.current];
    title = pourName(p) + (ar ? ' حتى ' : ' to ') + Math.round(p.cumulative) + ' g'; line = T('اسكب الآن', 'Pour now');
  } else if (state.current === -1) { title = T('اسكب ببطء', 'Pour slowly'); line = Math.round(state.poured) + ' / ' + Math.round(state.total) + ' g'; }
  else if (seconds > 0 && !done) {
    title = state.next ? T('انتظر', 'Wait') : T('التصفية', 'Drawdown');
    line = state.next ? T('الصبة التالية بعد ', 'Next pour in ') + formatTime(state.next.at! - seconds) : T('اترك الماء يكمل نزوله', 'Let the water finish draining');
  }
  if (done) { title = T('الوقت الإرشادي انتهى', 'Guide time reached'); line = ''; }
  if (seconds === 0 && !running) { title = T('جاهز', 'Ready'); line = state.timed.length ? T('ابدأ مع أول صبة', 'Start with the first pour') : ''; }
  return <View testID="brew-animation" style={{ alignItems: 'center', gap: 4 }}>
    <View style={{ width: 220, height: 230 }}>
      {pouring ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 104, width: 6, height: 92, borderRadius: 3, backgroundColor: '#9FD8E6CC' }} /> : null}
      <Svg width={220} height={230} viewBox="0 40 220 230">
        {pouring ? <Path d="M98 46q-30-24-70-14l-22 6 4 8 20-4q30-6 62 14z" fill="#C9CFD3" /> : null}
        <Defs><ClipPath id="bm-cone"><Path d="M38 96h144l-56 86h-32z" /></ClipPath><ClipPath id="bm-server"><Path d="M60 202h100v50q0 8-8 8h-84q-8 0-8-8z" /></ClipPath></Defs>
        <Path d="M30 92h160l-60 94h-40z" fill="#FFFFFF1A" stroke="#FFFFFF73" strokeWidth={2} />
        <G clipPath="url(#bm-cone)">
          <Rect x={30} y={bedTop} width={160} height={100} fill="#6B3A22" />
          {waterH > 0 ? <Rect x={30} y={bedTop - waterH} width={160} height={waterH} fill="#8FC9D68C" /> : null}
        </G>
        <Rect x={70} y={186} width={80} height={8} rx={3} fill="#C9B9A6" />
        <Path d="M58 200h104v52q0 10-10 10h-84q-10 0-10-10z" fill="#FFFFFF1A" stroke="#FFFFFF73" strokeWidth={2} />
        <G clipPath="url(#bm-server)"><Rect x={56} y={cupTop} width={108} height={70} fill="#5B2E1A" /></G>
      </Svg>
      <Drop active={running && drained > 2 && !done} x={108} top={146} fall={40} width={4} />
    </View>
    <Txt style={{ color: '#FFFFFFFF', fontWeight: '700', textAlign: 'center' }}>{title}</Txt>
    {line ? <Txt style={{ color: '#EADFD2FF', fontSize: 12, textAlign: 'center' }}>{line}</Txt> : null}
  </View>;
}
