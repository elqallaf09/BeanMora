// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { convertToXBloom, convertibleToXBloom, XBloomGeneratorError } from '../../apps/mobile/src/xbloomGenerator';
import type { RecipeItem } from '../../apps/mobile/src/data';
import type { XBloomPreferences } from '../../apps/mobile/src/xbloomDraft';

const pour = (volume: number, pause_seconds = 20, flow_rate = 3.2) => ({ volume, temperature: 90, flow_rate, pause_seconds, pattern_code: 2, vibration_before: null, vibration_after: null });
function machine(id: string, over: { model?: string; cup?: string; serving?: string; grind?: number } = {}): RecipeItem {
  return { id, title: 'xBloom ' + id, method: 'xbloom', dose: 15, sources: [], discovery: { servingStyle: over.serving ?? 'iced' },
    sourceBrew: { model: over.model ?? 'Studio', cup_type: over.cup ?? 'Omni', dose: 15, grind_size: over.grind ?? 50, pours: [pour(40, 35), pour(55), pour(55, 5)] } } as unknown as RecipeItem;
}
// The iced La Plata recipe from the catalog: 20 g, 150 ml at 92 °C in three 50 ml pours.
function hand(over: Partial<RecipeItem> = {}): RecipeItem {
  return { id: 'v60', title: 'La Plata iced', method: 'pour_over', dose: 20, water: 150, temperature: 92, temperatureMax: null,
    pours: [1, 2, 3].map(number => ({ number, grams: 50, at: null, bloom: false })), discovery: { servingStyle: 'iced' }, sourceBrew: {}, ...over } as unknown as RecipeItem;
}
const prefs = (over: Partial<XBloomPreferences> = {}): XBloomPreferences => ({ model: 'Studio', cup: 'Omni', serving: 'cold_or_iced', amount: '150', unit: 'water', coffee: '', flavor: '', ...over });
const pool = [machine('a', { grind: 48 }), machine('b', { grind: 52 }), machine('c', { grind: 50 })];
const reason = (run: () => unknown) => { try { run(); return 'ok'; } catch (e) { return e instanceof XBloomGeneratorError ? e.reason : 'other'; } };

describe('hand recipe to xBloom', () => {
  it('keeps the recipe dose, water, temperature and pour split, and takes machine settings from xBloom recipes', () => {
    const r = convertToXBloom(hand(), pool, prefs());
    expect([r.dose, r.water, r.temperature, r.serving]).toEqual([20, 150, 92, 'iced']);
    expect(r.pours.map(p => p.volume)).toEqual([50, 50, 50]);
    expect(r.grind).toBe(50);
    expect(r.pours.every(p => p.flow_rate === 3.2 && p.temperature === 92)).toBe(true);
    expect(r.convertedFrom).toMatchObject({ id: 'v60', ownPours: true, scaled: false });
    expect(r.provenance.pours).toBe('published');
    expect(r.ice).toBeGreaterThan(0);
  });
  it('turns published start times into the pause before the next pour', () => {
    const timed = hand({ pours: [{ number: 1, grams: 50, at: 0, bloom: true }, { number: 2, grams: 50, at: 45, bloom: false }, { number: 3, grams: 50, at: 80, bloom: false }] } as Partial<RecipeItem>);
    const r = convertToXBloom(timed, pool, prefs());
    // 50 ml at 3.2 ml/s takes about 16 s, so the waits are 45−16 and 35−16.
    expect(r.pours.map(p => p.pause_seconds)).toEqual([29, 19, 5]);
  });
  it('resizes a dose the machine cannot brew and borrows pours when the recipe has none', () => {
    const big = convertToXBloom(hand({ dose: 30, water: 480, pours: [] } as Partial<RecipeItem>), pool.map(p => ({ ...p, discovery: { servingStyle: 'hot' } }) as RecipeItem), prefs({ serving: 'hot' }));
    expect(big.dose).toBe(25); expect(big.water).toBe(400); expect(big.convertedFrom).toMatchObject({ scaled: true, ownPours: false });
    expect(big.pours.reduce((sum, p) => sum + p.volume, 0)).toBe(400);
    expect(big.ice).toBeNull();
  });
  it('only converts hand pour-over recipes, and only with machine recipes of the same kind', () => {
    expect(convertibleToXBloom(hand())).toBe(true);
    expect(convertibleToXBloom(hand({ method: 'espresso' } as Partial<RecipeItem>))).toBe(false);
    expect(convertibleToXBloom(hand({ water: null } as Partial<RecipeItem>))).toBe(false);
    expect(reason(() => convertToXBloom(hand(), [machine('o', { model: 'Original' }), machine('h', { serving: 'hot' })], prefs()))).toBe('NO_BASIS');
  });
});
