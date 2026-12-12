import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { Animated, View } from './native';
import { Txt } from './ui';
import { formatTime } from './manualBrew';
import { immersionState, mokaState, pourState, type Pour } from './brewAnimationModel';
import { Drop, Ice, useLoop } from './BrewAnimation';
import { Glow, PhaseTitle, Ripple, Steam, Stream, useReduceMotion } from './BrewMotion';

type Say = (ar: string, en: string) => string;
const GLASS = '#FFFFFF1A', EDGE = '#FFFFFF73', METAL = '#C9CFD3';

function Caption({ title, line, extra }: { title: string; line?: string; extra?: string }) {
  return <>
    <PhaseTitle text={title} />
    {line ? <Txt style={{ color: '#EADFD2FF', fontSize: 12, textAlign: 'center' }}>{line}</Txt> : null}
    {extra ? <Txt style={{ color: '#9FD8E6FF', fontSize: 12, textAlign: 'center' }}>{extra}</Txt> : null}
  </>;
}

/** French press and AeroPress: fill, steep, then press. */
export function ImmersionAnimation({ kind, seconds, running, target, pours, water, inverted, ice, T }: {
  kind: 'french_press' | 'aeropress'; seconds: number; running: boolean; target: number | null; pours: Pour[]; water: number | null;
  inverted: boolean; ice: { grams: string | null } | null; T: Say;
}) {
  const press = kind === 'french_press';
  const still = useReduceMotion();
  const s = immersionState(pours, water, target, seconds, running, press ? 20 : 30);
  const total = pourState(pours, water, target, seconds).total;
  const pouring = running && s.phase === 'pour';
  const steep = Math.min(1, seconds / Math.max(1, s.pressAt));
  let title = T('جاهز', 'Ready'), line = T('ابدأ بسكب الماء', 'Start by pouring the water'), extra = '';
  if (s.phase === 'pour') { title = T('اسكب الماء', 'Pour the water'); line = total ? Math.round(s.filled * total) + ' / ' + Math.round(total) + ' g' : ''; }
  if (s.phase === 'steep') { title = T('النقع', 'Steeping'); line = (press ? T('اضغط المكبس بعد ', 'Press in ') : T('اضغط بعد ', 'Press in ')) + formatTime(s.pressAt - seconds); }
  if (s.phase === 'press') {
    title = press ? T('اضغط المكبس ببطء', 'Press the plunger slowly') : T('اضغط ببطء وثبات', 'Press slowly and steadily');
    line = !press && inverted ? T('الطريقة مقلوبة: اقلبها فوق الكوب أولًا', 'Inverted: flip it onto the cup first') : '';
  }
  if (s.phase === 'done') { title = T('صبّ القهوة الآن', 'Pour the coffee now'); line = press ? T('لا تتركها فوق البن', 'Do not leave it on the grounds') : ''; }
  if (ice && s.phase === 'ready') extra = ice.grams ? T('ضع ', 'Put ') + ice.grams + T(' g ثلج في الكوب', ' g of ice in the cup') : T('ضع الثلج في الكوب', 'Put the ice in the cup');

  if (press) {
    const level = 252 - s.filled * 130, plate = s.phase === 'press' || s.phase === 'done' ? 104 + s.pressShare * 140 : Math.max(100, level - 8);
    const knob = 52 + s.pressShare * 28;
    return <View testID="brew-animation" style={{ alignItems: 'center', gap: 4 }}>
      <View style={{ width: 220, height: 230 }}>
        <Glow active={running && !still && s.phase === 'done'} x={110} y={140} />
        <Svg width={220} height={230} viewBox="0 40 220 230">
          {pouring ? <Path d="M98 46q-30-24-70-14l-22 6 4 8 20-4q30-6 62 14z" fill={METAL} /> : null}
          <Defs><ClipPath id="bm-press"><Path d="M69 99h82v146q0 8-8 8h-66q-8 0-8-8z" /></ClipPath></Defs>
          <Path d="M66 96h88v150q0 10-10 10h-68q-10 0-10-10z" fill={GLASS} stroke={EDGE} strokeWidth={2} />
          <G clipPath="url(#bm-press)">
            {s.filled > 0 ? <Rect x={60} y={level} width={100} height={260 - level} fill="#5B2E1A" opacity={0.35 + 0.6 * steep} /> : null}
            {/* Grounds float as a crust while steeping, then sit under the plate. */}
            {s.filled > 0 && s.phase !== 'press' && s.phase !== 'done' ? <Rect x={60} y={level} width={100} height={10} fill="#6B3A22" /> : null}
            {s.phase === 'press' || s.phase === 'done' ? <Rect x={60} y={plate + 5} width={100} height={Math.max(0, 256 - plate)} fill="#3A1D10" /> : null}
            {s.phase === 'ready' ? <Rect x={60} y={238} width={100} height={20} fill="#6B3A22" /> : null}
          </G>
          {s.phase !== 'ready' ? <Rect x={106} y={knob} width={8} height={Math.max(0, plate - knob)} fill={METAL} /> : null}
          {s.phase !== 'ready' ? <Rect x={70} y={plate} width={80} height={5} rx={2} fill="#D9DEE2" /> : null}
          <Rect x={60} y={86} width={100} height={10} rx={4} fill={METAL} />
          {s.phase !== 'ready' ? <Circle cx={110} cy={knob} r={8} fill="#2A1A12" stroke={METAL} strokeWidth={2} /> : null}
          <Path d="M154 118q34 2 32 36t-32 34" fill="none" stroke={METAL} strokeWidth={6} strokeLinecap="round" />
          <Rect x={62} y={240} width={96} height={18} rx={4} fill="none" stroke={METAL} strokeWidth={2} />
        </Svg>
        <Stream active={pouring} still={still} x={104} top={0} height={Math.max(50, level - 40)} />
        <Ripple active={pouring && !still} x={107} y={level - 40} />
        <Steam active={running && !still && s.phase === 'steep'} x={110} y={44} spread={48} />
      </View>
      <Caption title={title} line={line} extra={extra} />
    </View>;
  }

  const sealed = s.phase === 'steep' || s.phase === 'press' || s.phase === 'done';
  const seal = sealed ? 96 + s.pressShare * 92 : 60;
  const liquidTop = Math.max(seal + 4, 196 - s.filled * 96);
  const cup = 258 - s.pressShare * 30;
  return <View testID="brew-animation" style={{ alignItems: 'center', gap: 4 }}>
    <View style={{ width: 220, height: 230 }}>
      <Glow active={running && !still && s.phase === 'done'} x={110} y={150} />
      <Svg width={220} height={230} viewBox="0 40 220 230">
        {pouring ? <Path d="M98 46q-30-24-70-14l-22 6 4 8 20-4q30-6 62 14z" fill={METAL} /> : null}
        <Defs>
          <ClipPath id="bm-aero"><Rect x={90} y={94} width={40} height={102} /></ClipPath>
          <ClipPath id="bm-mug"><Path d="M72 216h76v34q0 8-8 8h-60q-8 0-8-8z" /></ClipPath>
        </Defs>
        <Path d="M70 214h80v36q0 10-10 10h-60q-10 0-10-10z" fill={GLASS} stroke={EDGE} strokeWidth={2} />
        <Path d="M150 224q18 0 18 14t-18 14" fill="none" stroke={EDGE} strokeWidth={3} />
        <G clipPath="url(#bm-mug)">
          <Rect x={60} y={cup} width={100} height={40} fill="#5B2E1A" />
          {ice ? <Ice coffeeTop={cup} /> : null}
        </G>
        <Rect x={88} y={92} width={44} height={106} rx={3} fill={GLASS} stroke={EDGE} strokeWidth={2} />
        <G clipPath="url(#bm-aero)">
          {s.filled > 0 ? <Rect x={88} y={liquidTop} width={44} height={200 - liquidTop} fill="#5B2E1A" opacity={0.4 + 0.55 * steep} /> : null}
          <Rect x={88} y={186} width={44} height={10} fill="#6B3A22" />
        </G>
        <Rect x={82} y={196} width={56} height={8} rx={3} fill="#4A4F55" />
        <Rect x={76} y={88} width={68} height={6} rx={3} fill="#4A4F55" />
        {sealed ? <>
          <Rect x={93} y={seal - 96} width={34} height={96} fill="#6E757C" opacity={0.9} />
          <Rect x={90} y={seal - 4} width={40} height={6} rx={2} fill="#2A2A2A" />
        </> : null}
      </Svg>
      <Stream active={pouring} still={still} x={104} top={0} height={Math.max(54, liquidTop - 40)} />
      <Ripple active={pouring && !still} x={107} y={liquidTop - 40} />
      <Stream active={running && s.phase === 'press'} still={still} x={108} top={164} height={Math.max(8, cup - 40 - 164)} width={4} color="#A2622F" />
      <Ripple active={running && !still && s.phase === 'press'} x={110} y={cup - 40} color="#E8B77C" />
    </View>
    <Caption title={title} line={line} extra={extra} />
  </View>;
}

/** A moka pot cut open: water below, coffee rising into the top chamber. */
export function MokaAnimation({ seconds, running, target, T }: { seconds: number; running: boolean; target: number | null; T: Say }) {
  const m = mokaState(target, seconds, running);
  const still = useReduceMotion();
  const flicker = useLoop(running && (m.phase === 'heat' || m.phase === 'flow'), 700);
  const coffeeTop = 188 - m.flow * 60, waterTop = 214 + m.flow * 34;
  const titles = {
    ready: [T('جاهز', 'Ready'), T('املأ القاعدة بالماء حتى أسفل صمام الأمان، والسلة بالبن بلا كبس', 'Fill the base to just below the valve; fill the basket without tamping')],
    heat: [T('التسخين', 'Heating'), T('على نار هادئة، والغطاء مفتوح', 'On gentle heat, lid open')],
    flow: [T('القهوة تصعد', 'Coffee is rising'), T('تدفق هادئ', 'A steady, gentle flow')],
    off: [T('ارفعه عن النار', 'Take it off the heat'), T('عند بدء الغرغرة', 'As soon as it starts to sputter')],
  } as const;
  const [title, line] = titles[m.phase];
  return <View testID="brew-animation" style={{ alignItems: 'center', gap: 4 }}>
    <View style={{ width: 220, height: 230 }}>
      <Glow active={running && !still && m.phase === 'off'} x={110} y={140} />
      <Svg width={220} height={230} viewBox="0 40 220 230">
        <Defs>
          <ClipPath id="bm-moka-top"><Path d="M74 116h72l-6 72h-60z" /></ClipPath>
          <ClipPath id="bm-moka-base"><Path d="M74 204h72l9 52h-90z" /></ClipPath>
        </Defs>
        <Path d="M66 112l8-14h72l8 14z" fill="#9AA3AA" />
        <Circle cx={110} cy={94} r={5} fill="#2A1A12" />
        <Path d="M70 112h80l-6 80h-68z" fill={GLASS} stroke={METAL} strokeWidth={2.5} />
        <G clipPath="url(#bm-moka-top)"><Rect x={60} y={coffeeTop} width={100} height={80} fill="#5B2E1A" /></G>
        <Rect x={106} y={128} width={8} height={62} fill="#8E979E" />
        <Path d="M70 126q-30 4-26 46" fill="none" stroke="#1E120C" strokeWidth={8} strokeLinecap="round" />
        <Rect x={78} y={192} width={64} height={10} fill="#8E979E" />
        <Path d="M72 202h76l10 58h-96z" fill={GLASS} stroke={METAL} strokeWidth={2.5} />
        <G clipPath="url(#bm-moka-base)"><Rect x={60} y={waterTop} width={100} height={60} fill="#8FC9D68C" /></G>
        <Rect x={84} y={196} width={52} height={10} fill="#6B3A22" />
        <Circle cx={150} cy={222} r={3.5} fill="#E7B66B" />
      </Svg>
      <Drop active={running && m.phase === 'flow'} x={108} top={80} fall={14} width={5} color="#A2622FFF" />
      <Steam active={running && !still && (m.phase === 'flow' || m.phase === 'off')} x={110} y={50} spread={34} />
      {running && m.phase !== 'off' ? <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 74, top: 220, flexDirection: 'row', gap: 6,
        opacity: flicker.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.65, 1, 0.65] }) }}>
        {[0, 1, 2, 3, 4].map(i => <View key={i} style={{ width: 8, height: 10, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: i % 2 ? '#5AA9E6FF' : '#8CC8F0FF' }} />)}
      </Animated.View> : null}
    </View>
    <Caption title={title} line={line} />
  </View>;
}
