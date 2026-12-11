import type { ManualPour } from './manualBrew';

export const ESPRESSO_METHODS = new Set(['espresso']);
export const POUR_OVER_METHODS = new Set(['pour_over', 'v60', 'kalita_wave', 'chemex', 'origami', 'orea', 'april', 'switch']);
export function animationKind(method: string): 'espresso' | 'pour' | null {
  return ESPRESSO_METHODS.has(method) ? 'espresso' : POUR_OVER_METHODS.has(method) ? 'pour' : null;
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
