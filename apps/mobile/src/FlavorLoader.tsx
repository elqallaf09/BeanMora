import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { View } from './native';
import { Loop, Stream, type Frame } from './BrewMotion';
import type { FlavorMotif } from './flavorMotif';

const SHELL = '#7A4A2B', FLESH = '#FFFDF7', LEAF = '#4E8B4A';

/** One piece of the tasting note being searched for, drawn 18 by 18. */
export function FlavorPiece({ motif, size = 18 }: { motif: FlavorMotif; size?: number }) {
  const c = motif.color;
  return <Svg width={size} height={size} viewBox="0 0 18 18">
    {motif.kind === 'chocolate' ? <>
      <Rect x={2} y={2} width={14} height={14} rx={3} fill={c} />
      <Line x1={9} y1={3} x2={9} y2={15} stroke="#FFFFFF40" strokeWidth={1} /><Line x1={3} y1={9} x2={15} y2={9} stroke="#FFFFFF40" strokeWidth={1} />
    </> : motif.kind === 'berry' ? <>
      <Circle cx={9} cy={10.5} r={6} fill={c} /><Circle cx={7} cy={8.5} r={1.4} fill="#FFFFFF80" />
      <Path d="M9 5c-2-3-4-2-4.5-1 1.5 0 3 .2 4.5 1 1.5-.8 3-1 4.5-1C13 3 11 2 9 5z" fill={LEAF} />
    </> : motif.kind === 'citrus' ? <>
      <Circle cx={9} cy={9} r={7.5} fill={c} /><Circle cx={9} cy={9} r={5.8} fill="#FFFFFF66" />
      {[0, 60, 120].map(a => <Line key={a} x1={9 - 5.6 * Math.cos(a * Math.PI / 180)} y1={9 - 5.6 * Math.sin(a * Math.PI / 180)} x2={9 + 5.6 * Math.cos(a * Math.PI / 180)} y2={9 + 5.6 * Math.sin(a * Math.PI / 180)} stroke={c} strokeWidth={1} />)}
    </> : motif.kind === 'flower' ? <>
      {[0, 72, 144, 216, 288].map(a => <Circle key={a} cx={9 + 4.6 * Math.sin(a * Math.PI / 180)} cy={9 - 4.6 * Math.cos(a * Math.PI / 180)} r={3.5} fill={c} stroke="#C9A9B8" strokeWidth={0.7} />)}
      <Circle cx={9} cy={9} r={2.6} fill="#F2C94C" />
    </> : motif.kind === 'nut' ? <>
      <Path d="M9 1.5c4.5 3 6.5 7.5 4.3 11.6-1.8 3.3-6.8 3.3-8.6 0C2.5 9 4.5 4.5 9 1.5z" fill={c} />
      <Path d="M9 4c-1.5 2.5-2 5-1.2 8" fill="none" stroke="#FFFFFF59" strokeWidth={1} strokeLinecap="round" />
    </> : motif.kind === 'syrup' ? <>
      <Path d="M9 1.5c3 5 5.5 7.6 5.5 10.6a5.5 5.5 0 0 1-11 0C3.5 9.1 6 6.5 9 1.5z" fill={c} />
      <Path d="M6.3 11.5a2.8 2.8 0 0 0 2 2.6" fill="none" stroke="#FFFFFF8C" strokeWidth={1.1} strokeLinecap="round" />
    </> : <>
      <Circle cx={9} cy={10.8} r={6.2} fill={c} /><Circle cx={7} cy={9} r={1.4} fill="#FFFFFF73" />
      <Path d="M9 5V2.5" stroke="#6B4226" strokeWidth={1.2} strokeLinecap="round" /><Path d="M9 4c1.5-2.5 4-2.5 5-1.5-1 1.5-3 2-5 1.5z" fill={LEAF} />
    </>}
  </Svg>;
}

function WholeCoconut() {
  return <Svg width={34} height={34} viewBox="0 0 34 34">
    <Circle cx={17} cy={17} r={16} fill={SHELL} />
    <Path d="M6 12q11-7 22 0M4 19q13-6 26 0M7 26q10-5 20 0" fill="none" stroke="#5E3720" strokeWidth={1.2} strokeLinecap="round" />
    <Circle cx={13} cy={9} r={1.7} fill="#3A2114" /><Circle cx={20} cy={8} r={1.7} fill="#3A2114" /><Circle cx={17} cy={13} r={1.7} fill="#3A2114" />
  </Svg>;
}
function HalfCoconut({ right = false }: { right?: boolean }) {
  // The cut face: shell, a ring of white flesh, and the hollow that held the water.
  return <Svg width={34} height={34} viewBox="0 0 34 34" style={right ? { transform: [{ scaleX: -1 }] } : undefined}>
    <Path d="M17 1A16 16 0 0 0 17 33Z" fill={SHELL} />
    <Path d="M17 4A13 13 0 0 0 17 30Z" fill={FLESH} />
    <Path d="M17 10A7 7 0 0 0 17 24Z" fill="#EADCC6" />
  </Svg>;
}

const hidden = (until: number): Frame[] => [{ at: 0, opacity: 0 }, { at: until, opacity: 0 }];
const WHOLE: Frame[] = [
  { at: 0, opacity: 0, y: -30 }, { at: 0.12, opacity: 1, y: 0 }, { at: 0.17, opacity: 1, y: -6 }, { at: 0.22, opacity: 1, y: 0 },
  { at: 0.27, opacity: 1, rotate: -9 }, { at: 0.31, opacity: 1, rotate: 9 }, { at: 0.35, opacity: 1, rotate: 0 }, { at: 0.36, opacity: 0 }, { at: 1, opacity: 0 },
];
const half = (side: -1 | 1): Frame[] => [...hidden(0.35), { at: 0.36, opacity: 1 }, { at: 0.48, opacity: 1, x: side * 15, rotate: side * 38, y: 3 },
  { at: 0.9, opacity: 1, x: side * 15, rotate: side * 38, y: 3 }, { at: 1, opacity: 0, x: side * 15, rotate: side * 38, y: 3 }];
const MILK: Frame[] = [...hidden(0.46), { at: 0.5, opacity: 1, y: 0 }, { at: 0.78, opacity: 1, y: 34 }, { at: 0.84, opacity: 0, y: 40 }, { at: 1, opacity: 0, y: 40 }];
const fall = (spin: number): Frame[] => [{ at: 0, opacity: 0, y: -8, rotate: -spin }, { at: 0.14, opacity: 1, y: 2, rotate: -spin / 2 },
  { at: 0.78, opacity: 1, y: 50, rotate: spin }, { at: 1, opacity: 0, y: 62, rotate: spin * 1.4 }];

/** The space above the cup while searching by tasting note: a coconut drops,
 * cracks and gives its milk; other notes fall into the cup piece by piece. */
export function FlavorFall({ motifs, still }: { motifs: FlavorMotif[]; still: boolean }) {
  const motif = motifs[0];
  const box = { width: 120, height: 62, direction: 'ltr' } as const;
  if (motif.kind === 'coconut') {
    const at = { position: 'absolute', left: 43, top: 6, width: 34, height: 34 } as const;
    if (still) return <View testID="flavor-fall" style={box}>
      <View style={[at, { transform: [{ translateX: -15 }, { rotate: '-38deg' }] }]}><HalfCoconut /></View>
      <View style={[at, { transform: [{ translateX: 15 }, { rotate: '38deg' }] }]}><HalfCoconut right /></View>
    </View>;
    return <View testID="flavor-fall" style={box}>
      <Loop frames={WHOLE} ms={2500} style={at}><WholeCoconut /></Loop>
      <Loop frames={half(-1)} ms={2500} style={at}><HalfCoconut /></Loop>
      <Loop frames={half(1)} ms={2500} style={at}><HalfCoconut right /></Loop>
      {[0, 1, 2].map(i => <Loop key={i} frames={MILK} ms={2500} delay={i * 140}
        style={{ position: 'absolute', left: 54 + i * 4, top: 26, width: 5, height: 8, borderRadius: 3, backgroundColor: FLESH, borderWidth: 0.6, borderColor: '#D8C9B4' }} />)}
    </View>;
  }
  if (still) return <View testID="flavor-fall" style={[box, { alignItems: 'center', justifyContent: 'center' }]}><FlavorPiece motif={motif} size={30} /></View>;
  return <View testID="flavor-fall" style={box}>
    {[0, 1, 2].map(i => <Loop key={i} frames={fall(i % 2 ? -50 : 50)} ms={1500} delay={i * 500}
      style={{ position: 'absolute', left: 30 + i * 19, top: 0, width: 22, height: 22 }}><FlavorPiece motif={motifs[i % motifs.length]} size={22} /></Loop>)}
  </View>;
}

/** The space above the cup while searching for espresso: a portafilter locked
 * into the group head, pulling a double shot into the cup below. */
export function EspressoPull({ still }: { still: boolean }) {
  return <View testID="espresso-pull" style={{ width: 120, height: 62, direction: 'ltr' }}>
    <Svg width={120} height={40} viewBox="0 0 120 40">
      <Rect x={26} y={2} width={68} height={12} rx={4} fill="#2A1A12" />
      <Path d="M36 14h48l-5 12h-38z" fill="#4A2E22" />
      <Rect x={82} y={17} width={34} height={6} rx={3} fill="#2A1A12" />
      <Rect x={50} y={26} width={5} height={7} rx={2} fill="#6B4434" /><Rect x={65} y={26} width={5} height={7} rx={2} fill="#6B4434" />
    </Svg>
    <Stream active still={still} x={51} top={33} height={36} width={3} color="#A2622F" />
    <Stream active still={still} x={66} top={33} height={36} width={3} color="#A2622F" />
  </View>;
}
