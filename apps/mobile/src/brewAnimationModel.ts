import type { ManualPour } from './manualBrew';

export const ESPRESSO_METHODS = new Set(['espresso']);
export const POUR_OVER_METHODS = new Set(['pour_over', 'v60', 'kalita_wave', 'chemex', 'origami', 'orea', 'april', 'switch']);
export type AnimationKind = 'espresso' | 'pour' | 'french_press' | 'aeropress' | 'moka';
export function animationKind(method: string): AnimationKind | null {
  if (ESPRESSO_METHODS.has(method)) return 'espresso';
  if (POUR_OVER_METHODS.has(method)) return 'pour';
  return method === 'french_press' ? 'french_press' : method === 'aeropress' ? 'aeropress' : method === 'moka_pot' ? 'moka' : null;
}
/** Drippers drawn alike share a shape; each family keeps its own look. */
export type DripperShape = 'cone' | 'origami' | 'wave' | 'flat' | 'chemex';
export function dripperShape(method: string): DripperShape {
  return method === 'chemex' ? 'chemex' : method === 'origami' ? 'origami' : method === 'kalita_wave' ? 'wave'
    : method === 'april' || method === 'orea' ? 'flat' : 'cone';
}

export type Pour = ManualPour & { cumulative: number };
/** Where a pour-over is at a given second, from the recipe's own pours. */
export function pourState(pours: Pour[], water: number | null, target: number | null, seconds: number) {
  const timed = pours.filter(p => p.at !== null).sort((a, b) => a.at! - b.at!);
  const total = water ?? timed.at(-1)?.cumulative ?? 0;
  if (!timed.length) {
    // No pour times: water goes in over the first 60% of the guide time.
    const span = (target ?? 180) * 0.6;
    return { poured: total * Math.min(1, seconds / span), current: seconds < span ? -1 : null, next: null as Pour | null, total, timed };
  }
  let poured = 0, current: number | null = null;
  timed.forEach((p, i) => {
    const gap = (timed[i + 1]?.at ?? p.at! + 30) - p.at!;
    const len = Math.max(5, Math.min(15, gap * 0.45));
    const from = i ? timed[i - 1].cumulative : 0;
    if (seconds >= p.at! + len) poured = p.cumulative;
    else if (seconds >= p.at!) { poured = from + (p.cumulative - from) * (seconds - p.at!) / len; current = i; }
  });
  const next = timed.find(p => p.at! > seconds) ?? null;
  return { poured, current, next, total, timed };
}


export type PourMotion = 'spiral' | 'circles' | 'center' | 'edges';
/** How a step says to pour, only when the text actually says it. */
export function pourMotion(text: string): PourMotion | null {
  const t = text.toLowerCase();
  if (/حلزون|spiral/.test(t)) return 'spiral';
  if (/دائر|دوائر|دائري|circular|circle/.test(t)) return 'circles';
  if (/(في|من) (ال)?(منتصف|وسط|مركز)|center|centre|middle/.test(t)) return 'center';
  if (/أطراف|حواف|الجوانب|edges|sides/.test(t)) return 'edges';
  return null;
}
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
/** Each pour's motion, from the recipe step that names its time or its amount. */
export function pourMotions(pours: Pour[], steps: { description: string; title?: string }[]): Record<number, PourMotion> {
  const out: Record<number, PourMotion> = {};
  for (const p of pours) {
    const step = steps.find(s => {
      const text = (s.title ?? '') + ' ' + s.description;
      const grams = new RegExp('(^|[^\\d.])' + Math.round(p.grams) + '\\s?(g|غ|جم)');
      return (p.at !== null && text.includes(clock(p.at))) || (p.bloom && /تزهير|bloom/i.test(text)) || grams.test(text);
    });
    const motion = step ? pourMotion(step.description) : null;
    if (motion) out[p.number] = motion;
  }
  return out;
}
/** Ice in the server: the stated amount or range, or iced serving with no amount. */
export function iceFor(servingStyle: string | undefined, iceGrams: number | undefined, min?: number, max?: number) {
  const amount = iceGrams && iceGrams > 0 ? String(Math.round(iceGrams))
    : min && max ? Math.round(min) + '–' + Math.round(max) : null;
  if (amount) return { iced: true, grams: amount };
  return servingStyle === 'iced' ? { iced: true, grams: null as string | null } : { iced: false, grams: null as string | null };
}

export type ImmersionPhase = 'ready' | 'pour' | 'steep' | 'press' | 'done';
/** A French press or AeroPress: fill, steep, then press over the last stretch of the guide time. */
export function immersionState(pours: Pour[], water: number | null, target: number | null, seconds: number, running: boolean, pressSeconds: number) {
  const goal = target ?? 240;
  const timed = pours.filter(p => p.at !== null);
  const fillEnd = Math.min(30, goal * 0.2);
  const filled = timed.length
    ? (() => { const s = pourState(pours, water, target, seconds); return s.total ? Math.min(1, s.poured / s.total) : 0; })()
    : Math.min(1, seconds / fillEnd);
  const pressAt = Math.max(fillEnd + 5, goal - pressSeconds);
  const pressShare = seconds <= pressAt ? 0 : Math.min(1, (seconds - pressAt) / (goal - pressAt));
  let phase: ImmersionPhase = 'steep';
  if (seconds === 0 && !running) phase = 'ready';
  else if (filled < 1) phase = 'pour';
  else if (seconds >= goal) phase = 'done';
  else if (pressShare > 0) phase = 'press';
  return { filled, phase, pressShare, pressAt, goal };
}

export type MokaPhase = 'ready' | 'heat' | 'flow' | 'off' ;
/** A moka pot has no fixed time: heat, coffee rises, then off the heat at the first sputter. */
export function mokaState(target: number | null, seconds: number, running: boolean) {
  const heatEnd = target ? target * 0.55 : 150;
  const flowEnd = target ?? heatEnd + 60;
  const flow = seconds <= heatEnd ? 0 : Math.min(1, (seconds - heatEnd) / (flowEnd - heatEnd));
  const phase: MokaPhase = seconds === 0 && !running ? 'ready' : seconds < heatEnd ? 'heat' : seconds < flowEnd ? 'flow' : 'off';
  return { phase, flow, heatShare: Math.min(1, seconds / heatEnd) };
}
