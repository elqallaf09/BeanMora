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

