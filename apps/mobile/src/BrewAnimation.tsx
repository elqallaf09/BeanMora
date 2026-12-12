import { useContext, useEffect, useRef } from 'react';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { Animated, Easing, View } from './native';
import { formatTime } from './manualBrew';
import { pourState, type AnimationKind, type DripperShape, type Pour, type PourMotion } from './brewAnimationModel';
import { dripper } from './BrewDrippers';
import { ImmersionAnimation, MokaAnimation } from './BrewImmersion';
export { animationKind } from './brewAnimationModel';
import { Language, Txt, useLabels } from './ui';
import { Beacon, Bubbles, Glow, PhaseTitle, Ripple, Steam, Stream, useReduceMotion } from './BrewMotion';

export function useLoop(active: boolean, ms: number, delay = 0) {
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

export function Drop({ active, x, top, fall, delay = 0, color = '#7A3E22FF', width = 5 }: { active: boolean; x: number; top: number; fall: number; delay?: number; color?: string; width?: number }) {
  const t = useLoop(active, 620, delay);
  if (!active) return null;
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left: x, top, width, height: 12, borderRadius: 3, backgroundColor: color,
    opacity: t.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0.25] }),
    transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, fall] }) }] }} />;
}


const MOTION_STEPS = 48;
function motionPoints(motion: PourMotion) {
  return Array.from({ length: MOTION_STEPS + 1 }, (_, i) => {
    const f = i / MOTION_STEPS;
    const turns = motion === 'spiral' ? 2.5 : motion === 'center' ? 3 : 2;
    const r = motion === 'spiral' ? 0.12 + f * 0.72 : motion === 'circles' ? 0.5 : motion === 'edges' ? 0.82 : 0.1;
    const a = f * turns * Math.PI * 2;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
}
export function motionLabel(motion: PourMotion, T: (a: string, e: string) => string) {
  return motion === 'spiral' ? T('بحركة حلزونية من المنتصف للخارج', 'In a spiral, center outward')
    : motion === 'circles' ? T('بحركة دائرية', 'In circles')
    : motion === 'edges' ? T('على الأطراف', 'Around the edges') : T('في المنتصف', 'In the center');
}
/** The bed seen from above, with a dot tracing where the kettle should go. */
function PourGuide({ motion, active }: { motion: PourMotion; active: boolean }) {
  const t = useLoop(true, motion === 'center' ? 1800 : 3200);
  const pts = motionPoints(motion), R = 30, input = pts.map((_, i) => i / MOTION_STEPS);
  const path = pts.map((p, i) => (i ? 'L' : 'M') + (R + p.x * R).toFixed(1) + ' ' + (R + p.y * R).toFixed(1)).join(' ');
  return <View testID="pour-guide" style={{ width: R * 2, height: R * 2, opacity: active ? 1 : 0.55 }}>
    <Svg width={R * 2} height={R * 2}>
      <Circle cx={R} cy={R} r={R - 1} fill="#6B3A22" stroke="#FFFFFF59" strokeWidth={1.5} />
      <Path d={path} fill="none" stroke="#9FD8E6" strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="3 3" />
    </Svg>
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: R - 5, top: R - 5, width: 10, height: 10, borderRadius: 5, backgroundColor: '#9FD8E6FF',
      transform: [
        { translateX: t.interpolate({ inputRange: input, outputRange: pts.map(p => p.x * R) }) },
        { translateY: t.interpolate({ inputRange: input, outputRange: pts.map(p => p.y * R) }) },
      ] }} />
  </View>;
}

export function Ice({ coffeeTop }: { coffeeTop: number }) {
  const cubes = [[70, 236, -12], [96, 240, 8], [122, 234, -4], [140, 242, 14]];
  return <G>{cubes.map(([x, y, r], i) => <Rect key={i} x={x} y={y} width={18} height={18} rx={4} transform={`rotate(${r} ${x + 9} ${y + 9})`}
    fill={y < coffeeTop ? '#E8F6FA99' : '#E8F6FA4D'} stroke="#FFFFFFB3" strokeWidth={1} />)}</G>;
}

/** The brew timer drawn as the brew itself: an espresso cup filling under the
 * portafilter, or a dripper with the kettle pouring each of the recipe's pours. */
export function BrewAnimation({ kind, shape = 'cone', seconds, running, target, pours, water, yieldGrams, motions = {}, ice = null, inverted = false }: {
  kind: AnimationKind; shape?: DripperShape; inverted?: boolean; seconds: number; running: boolean; target: number | null;
  pours: Pour[]; water: number | null; yieldGrams: number | null;
  motions?: Record<number, PourMotion>; ice?: { grams: string | null } | null;
}) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const T = (a: string, e: string) => (ar ? a : i18nUi(a, e));
  const still = useReduceMotion();
  if (kind === 'espresso') {
    const goal = target ?? 30, pre = Math.min(6, goal / 5);
    const flow = seconds > pre ? Math.min(1, (seconds - pre) / (goal - pre)) : 0;
    const flowing = running && seconds > pre && seconds < goal + 8;
    const phase = seconds === 0 ? T('جاهز', 'Ready') : seconds <= pre ? T('التشبع المسبق', 'Pre-infusion')
      : seconds < goal - 5 ? T('الاستخلاص', 'Extraction') : seconds <= goal ? T('نافذة الهدف', 'Target window') : T('تجاوز الوقت الإرشادي', 'Past the guide time');
    const liquidTop = 204 - flow * 70;
    return <View testID="brew-animation" style={{ alignItems: 'center', gap: 4 }}>
      <View style={{ width: 200, height: 200 }}>
        <Glow active={running && !still && flow >= 1} x={100} y={122} size={150} />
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
        <Stream active={flowing} still={still} x={88} top={48} height={liquidTop - 88} width={4} color="#A2622F" />
        <Stream active={flowing} still={still} x={108} top={48} height={liquidTop - 88} width={4} color="#A2622F" />
        <Ripple active={flowing && !still} x={100} y={liquidTop - 37} color="#E8B77C" />
        <Steam active={running && !still && flow >= 1} x={100} y={76} />
      </View>
      <PhaseTitle text={phase} still={still} />
      {yieldGrams ? <Txt style={{ color: '#EADFD2FF', fontSize: 12, textAlign: 'center' }}>{T('في الكوب تقريبًا: ', 'In the cup, about: ') + Math.round(flow * yieldGrams) + ' / ' + yieldGrams + ' g'}</Txt> : null}
    </View>;
  }
  if (kind === 'french_press' || kind === 'aeropress') return <ImmersionAnimation kind={kind} seconds={seconds} running={running} target={target} pours={pours} water={water} inverted={inverted} ice={ice} T={T} />;
  if (kind === 'moka') return <MokaAnimation seconds={seconds} running={running} target={target} T={T} />;
  const state = pourState(pours, water, target, seconds);
  const pouring = running && state.current !== null;
  const done = target ? seconds >= target : false;
  const drained = Math.min(state.poured, Math.max(0, seconds - 8) * (state.total / Math.max(60, (target ?? 180) - 10)));
  const inCone = Math.max(0, state.poured - drained);
  const share = state.total ? state.poured / state.total : 0;
  const d = dripper(shape);
  const bedTop = d.bedBottom - 12 - share * d.bedRise;
  const waterH = state.total ? Math.min(64, (inCone / state.total) * 140) : 0;
  const surface = bedTop - waterH;
  const blooming = running && state.current !== null && state.current >= 0 && !!state.timed[state.current]?.bloom;
  // The last three seconds before a pour: the kettle comes in and the landing spot pulses.
  const soon = running && !pouring && !done && !!state.next && state.next.at! - seconds <= 3;
  const cupTop = d.cupBottom - (state.total ? Math.min(1, drained / state.total) : 0) * d.cupRise;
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
  // The current pour's motion, or the next one's while waiting, when the recipe states it.
  const guided = state.current !== null && state.current >= 0 ? state.timed[state.current] : !done ? state.next : null;
  const motion = guided ? motions[guided.number] ?? null : null;
  if (motion && running && state.current !== null && state.current >= 0) line = T('اسكب الآن · ', 'Pour now · ') + motionLabel(motion, T);
  const iceLine = ice && seconds === 0 && !running
    ? (ice.grams ? T('ضع ', 'Put ') + ice.grams + T(' g ثلج في الوعاء', ' g of ice in the server') : T('ضع الثلج في الوعاء', 'Put the ice in the server')) : '';
  return <View testID="brew-animation" style={{ alignItems: 'center', gap: 4 }}>
    <View style={{ width: 220, height: 230 }}>
      <Glow active={running && !still && done} x={110} y={150} />
      <Svg width={220} height={230} viewBox="0 40 220 230">
        {pouring || soon ? <Path d="M98 46q-30-24-70-14l-22 6 4 8 20-4q30-6 62 14z" fill="#C9CFD3" opacity={pouring ? 1 : 0.45} /> : null}
        <Defs><ClipPath id="bm-cone"><Path d={d.clip} /></ClipPath><ClipPath id="bm-server"><Path d={d.serverClip} /></ClipPath></Defs>
        {d.body}
        <G clipPath="url(#bm-cone)">
          <Rect x={20} y={bedTop} width={180} height={100} fill="#6B3A22" />
          {waterH > 0 ? <Rect x={20} y={bedTop - waterH} width={180} height={waterH} fill="#8FC9D68C" /> : null}
        </G>
        {d.server}
        <G clipPath="url(#bm-server)">
          <Rect x={40} y={cupTop} width={140} height={80} fill={ice ? '#5B2E1AE6' : '#5B2E1A'} />
          {ice ? <Ice coffeeTop={cupTop} /> : null}
        </G>
        {d.front}
      </Svg>
      <Stream active={pouring} still={still} x={104} top={0} height={Math.max(40, surface - 40)} />
      <Ripple active={pouring && !still} x={107} y={surface - 40} />
      <Beacon active={soon && !still} x={107} y={surface - 40} />
      <Bubbles active={blooming && !still} x={88} y={surface - 44} width={36} />
      <Steam active={running && !still && !pouring && inCone > 1 && !done} x={107} y={surface - 46} spread={40} />
      <Drop active={running && drained > 2 && !done} x={d.drop.x} top={d.drop.top} fall={d.drop.fall} width={4} />
      {motion ? <View style={{ position: 'absolute', top: 100, [ar ? 'left' : 'right']: -8, alignItems: 'center', gap: 2 }}>
        <PourGuide motion={motion} active={pouring} />
        <Txt style={{ color: '#EADFD2FF', fontSize: 10 }}>{T('من فوق', 'From above')}</Txt>
      </View> : null}
    </View>
    <PhaseTitle text={title} still={still} />
    {line ? <Txt style={{ color: '#EADFD2FF', fontSize: 12, textAlign: 'center' }}>{line}</Txt> : null}
    {iceLine ? <Txt style={{ color: '#9FD8E6FF', fontSize: 12, textAlign: 'center' }}>{iceLine}</Txt> : null}
  </View>;
}
