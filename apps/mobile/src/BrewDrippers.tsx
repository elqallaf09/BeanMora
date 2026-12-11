import type { ReactNode } from 'react';
import { Circle, Path, Rect } from 'react-native-svg';
import type { DripperShape } from './brewAnimationModel';

const GLASS = '#FFFFFF1A', EDGE = '#FFFFFF73', LINE = '#FFFFFF40';
export type Dripper = {
  /** Drawn behind the coffee bed. */ body: ReactNode;
  /** Inside of the dripper, where bed and water show. */ clip: string;
  bedBottom: number; bedRise: number;
  /** Drawn over the bed: ribs, pleats, waves. */ front: ReactNode;
  /** The vessel the coffee drips into, and its inside. */ server: ReactNode; serverClip: string;
  cupBottom: number; cupRise: number;
  drop: { x: number; top: number; fall: number };
};

const jug = { server: <Path d="M58 200h104v52q0 10-10 10h-84q-10 0-10-10z" fill={GLASS} stroke={EDGE} strokeWidth={2} />,
  serverClip: 'M60 202h100v50q0 8-8 8h-84q-8 0-8-8z', cupBottom: 260, cupRise: 56 };

/** Origami: a pleated cone, zigzag rim. */
function origamiRim() {
  let d = 'M30 92';
  for (let x = 30; x < 190; x += 10) d += ` L${x + 5} 85 L${x + 10} 92`;
  return d + ' L130 186 L90 186 Z';
}
function origamiPleats() {
  const lines: ReactNode[] = [];
  for (let x = 35; x < 190; x += 10) {
    const bottom = 90 + ((x - 30) / 160) * 40;
    lines.push(<Path key={x} d={`M${x} 86 L${bottom.toFixed(1)} 184`} stroke="#F3D1C6" strokeOpacity={0.35} strokeWidth={1} />);
  }
  return lines;
}
/** Kalita Wave: the fluted filter's ripples along the rim. */
function waveRim() {
  let d = 'M40 96';
  for (let x = 40; x < 180; x += 8) d += ` q2 -6 4 0 q2 6 4 0`;
  return d;
}

export function dripper(shape: DripperShape): Dripper {
  switch (shape) {
    case 'origami': return {
      body: <Path d={origamiRim()} fill="#F2C9BC26" stroke="#F3D1C6" strokeWidth={2} strokeLinejoin="round" />,
      clip: 'M38 96h144l-56 86h-32z', bedBottom: 182, bedRise: 40,
      front: <>{origamiPleats()}<Rect x={62} y={186} width={96} height={9} rx={4} fill="#E9B7A8" /></>,
      ...jug, drop: { x: 108, top: 146, fall: 40 },
    };
    case 'wave': return {
      body: <Path d="M40 96h140l-30 78h-80z" fill={GLASS} stroke="#D9DEE2" strokeWidth={2} />,
      clip: 'M46 100h128l-27 70h-74z', bedBottom: 170, bedRise: 34,
      front: <>
        <Path d={waveRim()} fill="none" stroke="#FFFFFFD9" strokeWidth={1.5} />
        {[0, 1, 2, 3, 4, 5].map(i => <Path key={i} d={`M${62 + i * 19} 102 l${(i - 2.5) * 3} 64`} stroke="#FFFFFF" strokeOpacity={0.2} strokeWidth={1} />)}
        <Rect x={56} y={174} width={108} height={7} rx={3} fill="#C7CDD2" />
        {[96, 110, 124].map(x => <Circle key={x} cx={x} cy={177} r={1.8} fill="#3A2A22" />)}
      </>,
      ...jug, drop: { x: 108, top: 138, fall: 48 },
    };
    case 'flat': return {
      body: <Path d="M22 110h176l-26 64h-124z" fill={GLASS} stroke={EDGE} strokeWidth={2} />,
      clip: 'M30 114h160l-22 56h-116z', bedBottom: 170, bedRise: 26,
      front: <>
        {[0, 1, 2, 3, 4, 5, 6].map(i => <Path key={i} d={`M${54 + i * 19} 116 L${68 + i * 14} 168`} stroke={LINE} strokeWidth={1} />)}
        <Rect x={46} y={174} width={128} height={8} rx={4} fill="#C9B9A6" />
      </>,
      ...jug, drop: { x: 108, top: 138, fall: 48 },
    };
    case 'chemex': return {
      body: <>
        <Path d="M36 78h148l-60 92h-28z" fill={GLASS} stroke={EDGE} strokeWidth={2} />
        <Path d="M44 78l18-16 18 16" fill="#FFFFFFE6" />
      </>,
      clip: 'M44 82h132l-56 84h-20z', bedBottom: 166, bedRise: 36,
      front: <>
        <Path d="M90 150h40l-6 28h-28z" fill="#8B5A3C" />
        <Path d="M110 164l-14 16M110 164l14 16" stroke="#C9A27A" strokeWidth={2} strokeLinecap="round" />
        <Circle cx={110} cy={164} r={3} fill="#5A3624" />
      </>,
      server: <Path d="M96 178q-50 18-50 60q0 22 22 24h84q22-2 22-24q0-42-50-60z" fill={GLASS} stroke={EDGE} strokeWidth={2} />,
      serverClip: 'M98 182q-46 18-46 56q0 18 18 20h80q18-2 18-20q0-38-46-56z', cupBottom: 258, cupRise: 44,
      drop: { x: 108, top: 138, fall: 46 },
    };
    default: return {
      body: <Path d="M30 92h160l-60 94h-40z" fill={GLASS} stroke={EDGE} strokeWidth={2} />,
      clip: 'M38 96h144l-56 86h-32z', bedBottom: 182, bedRise: 40,
      front: <>
        {/* V60: spiral ribs and the single large hole */}
        <Path d="M62 100q26 38 42 80M158 100q-26 38-42 80M86 100q10 36 20 78M134 100q-10 36-20 78" fill="none" stroke={LINE} strokeWidth={1.2} />
        <Path d="M188 104q22 4 18 26q-4 14-26 12" fill="none" stroke={EDGE} strokeWidth={3} />
        <Rect x={70} y={186} width={80} height={8} rx={3} fill="#C9B9A6" />
      </>,
      ...jug, drop: { x: 108, top: 146, fall: 40 },
    };
  }
}
