import type { RecipeItem } from './data';
import type { SourceBrew } from './sourceBrew';
import { compatibleXBloom, type XBloomDraft, type XBloomPreferences } from './xbloomDraft';

/** Where a number came from, so the UI never presents an estimate as sourced. */
export type Provenance = 'published' | 'estimate' | 'preference';
export type XBloomTaste = '' | 'fruity' | 'floral' | 'bright' | 'light' | 'balanced' | 'sweet' | 'chocolate' | 'full';
export type GeneratedPour = { volume: number; temperature: number | null; flow_rate: number | null; pause_seconds: number | null; pattern_code: number | null };
export interface GeneratedXBloom {
  model: 'Studio' | 'Original'; cup: 'Omni' | 'xPod'; serving: 'hot' | 'iced';
  dose: number; water: number; ratio: number; grind: number; temperature: number;
  pours: GeneratedPour[]; seconds: number | null;
  templateId: string; sourceIds: string[];
  /** 'general' when no published recipe matched the coffee itself. */
  basis: 'coffee' | 'general';
  /** Built for a tasting note that has too few published recipes to stand alone. */
  invented: boolean;
  /** Published recipes carrying that note that were given extra weight. */
  favored: number;
  /** Suggested ice in the cup for iced drinks, in grams. Always an estimate. */
  ice: number | null;
  provenance: { grind: Provenance; temperature: Provenance; ratio: Provenance; pours: Provenance; seconds: Provenance };
  tasteShift: { grind: number; temperature: number };
  /** Set when the recipe is a hand recipe converted for the machine. */
  convertedFrom?: { id: string; title: string; scaled: boolean; ownPours: boolean; ownIce: boolean };
}
export type GeneratorFailure = 'NO_BASIS' | 'AMOUNT' | 'DOSE_RANGE' | 'WATER_RANGE' | 'INVALID';
export class XBloomGeneratorError extends Error { constructor(readonly reason: GeneratorFailure) { super(reason); } }

// Machine limits. Grind steps are documented (80 on both grinders); the dose
// and water windows are the ranges present in the published recipes we hold.
export const XBLOOM_LIMITS = {
  Studio: { dose: [5, 25], grind: [1, 80], temperature: [70, 99] },
  Original: { dose: [15, 25], grind: [1, 80], temperature: [85, 99] },
} as const;
const WATER = [50, 500] as const;
export type IceLevel = 'light' | 'regular' | 'extra';
/** `drinkSize` is the finished drink in ml: brew water when hot, brew water plus ice when iced. */
export type GeneratorOptions = { general?: boolean; ice?: IceLevel; drinkSize?: number;
  /** Recipe ids that carry the wanted tasting note: they count three times and lend the pour structure. */
  favored?: string[];
  /** Taste family of the wanted note, applied when the person chose no taste themselves. */
  noteTaste?: XBloomTaste; invented?: boolean };
const FAVORED_WEIGHT = 3;
// Tasting notes grouped by the extraction direction that usually suits them.
// A rule of thumb for invented recipes, always labelled as a preference.
const NOTE_FAMILIES: [Exclude<XBloomTaste, ''>, RegExp][] = [
  ['bright', /orange|lemon|lime|citrus|grapefruit|tangerine|mandarin|برتقال|ليمون|حمضي|يوسفي|جريب/i],
  ['floral', /jasmine|lavender|hibiscus|rose|floral|tea|bergamot|ياسمين|لافندر|كركديه|ورد|زهر|شاي|برغموت/i],
  ['chocolate', /chocolate|cocoa|cacao|mocha|شوكولات|كاكاو|موكا/i],
  ['full', /coconut|nut|hazelnut|almond|walnut|pecan|peanut|tahini|جوز|مكسرات|بندق|لوز|فستق|فول سوداني|طحينة/i],
  ['sweet', /honey|caramel|sugar|vanilla|toffee|molasses|date|maple|عسل|كراميل|سكر|فانيلا|توفي|دبس|تمر|قيقب/i],
  ['fruity', /berry|strawberry|cherry|peach|apricot|mango|pineapple|lychee|guava|passion|melon|apple|grape|plum|fig|pomegranate|tropical|fruit|فراول|توت|كرز|خوخ|مشمش|مانجو|أناناس|اناناس|ليتشي|جواف|باشن|بطيخ|شمام|تفاح|عنب|برقوق|تين|رمان|استوائي|فاكه/i],
];
/** The taste family a tasting note belongs to, or '' when nothing is known about it. */
export function tasteForNote(note: string): XBloomTaste {
  const text = note.trim();
  return text ? NOTE_FAMILIES.find(([, pattern]) => pattern.test(text))?.[0] ?? '' : '';
}
// Hot recipes in the library sit at a median 1:16 on every machine and dripper,
// iced ones near 1:10; the difference is the water the ice is expected to add.
const HOT_RATIO = 16;
const ICE_FACTOR: Record<IceLevel, number> = { light: 0.7, regular: 1, extra: 1.3 };
const GENERAL_POOL = 30;
const round1 = (value: number) => Math.round(value * 10) / 10;
const clamp = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value));
const digits = (text: string) => Number(text.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace('٫', '.').trim());

type Basis = { id: string; weight: number; dose: number; water: number; grind: number; temperature: number; pours: NonNullable<SourceBrew['pours']> };
function basis(recipe: RecipeItem, rank: number): Basis | null {
  const brew = recipe.sourceBrew, pours = brew.pours;
  const dose = brew.dose ?? recipe.dose;
  const grind = Number(brew.grind_size ?? recipe.grindSetting);
  if (!pours?.length || pours.length > 9 || pours.some(p => !p.volume || p.volume <= 0) || !dose || dose <= 0
    || !Number.isFinite(grind) || grind < 1 || grind > 80) return null;
  const temperature = pours.find(p => p.temperature != null)?.temperature;
  if (!temperature) return null;
  const score = recipe.labelMatch?.score ?? recipe.coffeeMatch?.score;
  // Rank decay keeps the closest coffee dominant when no similarity score exists.
  const weight = typeof score === 'number' && score > 0 ? score : 1 / (rank + 1);
  return { id: recipe.id, weight, dose, water: pours.reduce((sum, p) => sum + p.volume!, 0), grind, temperature, pours };
}
/** Weighted median: robust to one unusual recipe, never an average of extremes. */
function weightedMedian(items: { value: number; weight: number }[]): number {
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const half = sorted.reduce((sum, item) => sum + item.weight, 0) / 2;
  let running = 0;
  for (const item of sorted) { running += item.weight; if (running >= half) return item.value; }
  return sorted[sorted.length - 1].value;
}
// One small step in a conventional direction; always labelled as a preference.
const TASTE: Record<Exclude<XBloomTaste, ''>, { grind: number; temperature: number }> = {
  fruity: { grind: 1, temperature: -1 }, floral: { grind: 1, temperature: -1 }, bright: { grind: 1, temperature: -1 }, light: { grind: 2, temperature: 0 },
  balanced: { grind: 0, temperature: 0 }, sweet: { grind: -1, temperature: 0 },
  chocolate: { grind: -1, temperature: 1 }, full: { grind: -2, temperature: 0 },
};

export function validateGenerated(recipe: GeneratedXBloom): void {
  const limits = XBLOOM_LIMITS[recipe.model];
  const total = round1(recipe.pours.reduce((sum, pour) => sum + pour.volume, 0));
  const within = (value: number, [low, high]: readonly [number, number]) => Number.isFinite(value) && value >= low && value <= high;
  if (!recipe.pours.length || recipe.pours.length > 9 || recipe.pours.some(p => !Number.isFinite(p.volume) || p.volume <= 0
      || (p.temperature !== null && !within(p.temperature, limits.temperature)) || (p.pause_seconds !== null && p.pause_seconds < 0))
    || Math.abs(total - recipe.water) > 0.05 || !within(recipe.dose, limits.dose) || !within(recipe.water, WATER)
    || !Number.isInteger(recipe.grind) || !within(recipe.grind, limits.grind) || !within(recipe.temperature, limits.temperature)
    || !within(recipe.ratio, [5, 22]) || Math.abs(recipe.ratio - recipe.water / recipe.dose) > 0.06
    || (recipe.seconds !== null && (!Number.isFinite(recipe.seconds) || recipe.seconds <= 0))) throw new XBloomGeneratorError('INVALID');
}

/** Blend the closest published recipes for the selected machine, dripper and
 * serving into one recipe. Deterministic: same inputs, same output. */
export function generateXBloom(matches: RecipeItem[], preferences: XBloomPreferences, taste: XBloomTaste = '', options: GeneratorOptions = {}): GeneratedXBloom {
  const limits = XBLOOM_LIMITS[preferences.model];
  const usable = matches.filter(recipe => compatibleXBloom(recipe, preferences))
    .flatMap((recipe, rank) => basis(recipe, rank) ?? []).slice(0, options.general ? GENERAL_POOL : 5)
    // A general pool has no closest coffee, so every recipe counts the same.
    .map(item => options.general ? { ...item, weight: options.favored?.includes(item.id) ? FAVORED_WEIGHT : 1 } : item);
  if (!usable.length) throw new XBloomGeneratorError('NO_BASIS');
  const sized = options.drinkSize !== undefined;
  const amount = sized ? options.drinkSize! : digits(preferences.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new XBloomGeneratorError('AMOUNT');
  const iced = preferences.serving !== 'hot';
  const iceFactor = ICE_FACTOR[options.ice ?? 'regular'];
  const appliedTaste = taste || options.noteTaste || '';
  const shift = appliedTaste ? TASTE[appliedTaste] : { grind: 0, temperature: 0 };
  const baseGrind = Math.round(weightedMedian(usable.map(b => ({ value: b.grind, weight: b.weight }))));
  const baseTemperature = weightedMedian(usable.map(b => ({ value: b.temperature, weight: b.weight })));
  const baseRatio = weightedMedian(usable.map(b => ({ value: b.water / b.dose, weight: b.weight })));
  // Pour structure: the closest coffee's, or for a general pool the most typical recipe's.
  const distance = (b: Basis) => Math.abs(b.water / b.dose - baseRatio) / baseRatio + Math.abs(b.grind - baseGrind) / 80;
  const lending = options.general ? usable.find(item => options.favored?.includes(item.id)) : undefined;
  const template = lending ?? (options.general ? usable.reduce((best, item) => distance(item) < distance(best) ? item : best)
    : usable.reduce((best, item) => item.weight > best.weight ? item : best));
  const grind = clamp(baseGrind + shift.grind, limits.grind);
  const temperature = clamp(Math.round(baseTemperature + shift.temperature), limits.temperature);

  // Ice replaces the water an iced recipe leaves out relative to the hot ratio.
  const icePerGram = iced ? Math.max(0, HOT_RATIO - baseRatio) * iceFactor : 0;
  // xBloom takes whole grams only; a decimal dose makes it reject the recipe.
  const exactDose = sized ? amount / (baseRatio + icePerGram) : preferences.unit === 'dose' ? amount : amount / baseRatio;
  let dose = Math.round(exactDose);
  if (dose < limits.dose[0] || dose > limits.dose[1]) throw new XBloomGeneratorError('DOSE_RANGE');
  const water = !sized && preferences.unit === 'water' ? Math.round(amount) : Math.round((sized ? exactDose : dose) * baseRatio);
  if (water < WATER[0] || water > WATER[1]) throw new XBloomGeneratorError('WATER_RANGE');
  if (!sized && preferences.unit === 'water') dose = Math.round(water / baseRatio);

  // Keep the best match's pour structure; scale volumes and re-close the sum.
  const scale = water / template.water;
  const delta = temperature - template.temperature;
  const pours: GeneratedPour[] = template.pours.map(p => ({
    volume: Math.max(1, Math.round(p.volume! * scale)),
    temperature: p.temperature == null ? null : clamp(Math.round(p.temperature + delta), limits.temperature),
    // Sources may omit a field entirely; a missing value is unknown, never zero.
    flow_rate: p.flow_rate ?? null, pause_seconds: p.pause_seconds ?? null, pattern_code: p.pattern_code ?? null,
  }));
  pours[pours.length - 1].volume = water - pours.slice(0, -1).reduce((sum, p) => sum + p.volume, 0);
  const timed = pours.every(p => p.flow_rate !== null && p.flow_rate > 0 && p.pause_seconds !== null);
  const seconds = timed ? Math.round(pours.reduce((sum, p) => sum + p.volume / p.flow_rate! + p.pause_seconds!, 0)) : null;
  const iceDose = sized ? exactDose : dose;
  const ice = iced ? Math.max(0, Math.round(iceDose * (HOT_RATIO - water / iceDose) * iceFactor / 5) * 5) : null;
  const moved = (value: number) => value !== 0 ? 'preference' as const : 'published' as const;
  const result: GeneratedXBloom = {
    model: preferences.model, cup: preferences.cup, serving: iced ? 'iced' : 'hot',
    dose, water, ratio: Math.round(water / dose * 10) / 10, grind, temperature, pours, seconds,
    templateId: template.id, sourceIds: usable.map(b => b.id), basis: options.general ? 'general' : 'coffee', ice,
    invented: !!options.invented, favored: usable.filter(b => options.favored?.includes(b.id)).length,
    provenance: { grind: moved(grind - baseGrind), temperature: moved(temperature - Math.round(baseTemperature)), ratio: 'published',
      pours: Math.abs(scale - 1) < 0.001 && delta === 0 ? 'published' : 'estimate', seconds: 'estimate' },
    tasteShift: { grind: grind - baseGrind, temperature: temperature - Math.round(baseTemperature) },
  };
  validateGenerated(result);
  return result;
}

/** Same shape the member recipe form already saves for adapted xBloom drafts. */
export function generatedDraft(recipe: GeneratedXBloom, template: RecipeItem, coffee: string, ar: boolean): XBloomDraft {
  const steps = recipe.pours.map((p, i) => `${i + 1}. ${p.volume} ml` + (p.temperature !== null ? ` · ${p.temperature}°C` : '')
    + (p.flow_rate !== null ? ` · ${p.flow_rate} ml/s` : '') + (p.pause_seconds !== null ? ` · ${ar ? 'توقف' : 'Pause'} ${p.pause_seconds}s` : '')).join('\n');
  const name = coffee.trim() || template.labelMatch?.label.name || template.coffeeMatch?.coffee.name || template.discovery?.coffeeName || template.title;
  return {
    values: { method: 'xbloom', visibility: 'private', name: `${name} · ${recipe.model}`, coffee_name: name, roaster_name: '',
      dose: String(recipe.dose), water: String(recipe.water), temperature: String(recipe.temperature), seconds: recipe.seconds ? String(recipe.seconds) : '',
      grind: String(recipe.grind), steps, source_url: template.sources[0]?.url ?? '',
      description: `${recipe.model} · ${recipe.cup}\n${ar ? `وصفة مولّدة من أقرب ${recipe.sourceIds.length} وصفات منشورة لنفس الجهاز. لم تُختبر على جهازك؛ عدّلها حسب الطعم.` : `Generated from the ${recipe.sourceIds.length} closest published recipes for the same machine. Not tested on your machine; adjust to taste.`}\n${recipe.ice ? (ar ? `الماء هو ماء الاستخلاص. الثلج في الكوب: حوالي ${recipe.ice} g (تقدير).` : `Water is brew water. Ice in the cup: about ${recipe.ice} g (estimate).`) : (ar ? 'الماء هو ماء الاستخلاص ولا يشمل الثلج.' : 'Water is brew water and excludes ice.')}` },
    brew: { ...template.sourceBrew, model: recipe.model, cup_type: recipe.cup, dose: recipe.dose, water_ml: recipe.water, poured_water_ml: recipe.water,
      ratio: recipe.water / recipe.dose, grind_size: recipe.grind,
      pours: recipe.pours.map((p, i) => ({ ...template.sourceBrew.pours![i], ...p })),
      adapted: true, adapted_from_recipe_id: template.id, discovery: { serving_style: recipe.serving } },
  };
}

/** Hand pour-over methods whose dose, water, temperature and pours carry over to xBloom. */
export const XBLOOM_CONVERTIBLE = ['v60', 'pour_over', 'kalita_wave', 'origami', 'april', 'orea', 'switch', 'chemex', 'auto_drip'] as const;
export function convertibleToXBloom(recipe: RecipeItem): boolean {
  const { dose, water } = recipe;
  return (XBLOOM_CONVERTIBLE as readonly string[]).includes(recipe.method) && !!dose && !!water && water / dose >= 5 && water / dose <= 22;
}
const median = (values: number[]) => weightedMedian(values.map(value => ({ value, weight: 1 })));
/** Converts a hand pour-over recipe for an xBloom machine. The recipe's own
 * dose, brew water, temperature, pour split and ice are kept. What a hand recipe
 * cannot say about the machine (grind number, flow rate, pause and pouring
 * pattern) comes from published xBloom recipes for the same machine, dripper and
 * serving. Deterministic: same inputs, same output. */
export function convertToXBloom(source: RecipeItem, pool: RecipeItem[], preferences: XBloomPreferences): GeneratedXBloom {
  if (!convertibleToXBloom(source)) throw new XBloomGeneratorError('INVALID');
  const limits = XBLOOM_LIMITS[preferences.model];
  const usable = pool.filter(recipe => compatibleXBloom(recipe, preferences)).flatMap((recipe, rank) => basis(recipe, rank) ?? []).slice(0, GENERAL_POOL)
    .map(item => ({ ...item, weight: 1 }));
  if (!usable.length) throw new XBloomGeneratorError('NO_BASIS');
  const iced = preferences.serving !== 'hot';
  // Keep the hand recipe's size unless the machine cannot brew that dose.
  let dose = source.dose!, water = source.water!;
  const ratio = water / dose;
  const fitted = clamp(dose, limits.dose);
  const scaled = fitted !== dose;
  if (scaled) { dose = fitted; water = dose * ratio; }
  dose = Math.round(dose); water = Math.round(water); // xBloom takes whole grams only
  if (water < WATER[0] || water > WATER[1]) throw new XBloomGeneratorError('WATER_RANGE');
  const baseGrind = Math.round(weightedMedian(usable.map(b => ({ value: b.grind, weight: 1 }))));
  const poolTemperature = Math.round(weightedMedian(usable.map(b => ({ value: b.temperature, weight: 1 }))));
  const temperature = clamp(Math.round(source.temperature ?? source.temperatureMax ?? poolTemperature), limits.temperature);
  // The pour structure the machine settings are borrowed from.
  const baseRatio = weightedMedian(usable.map(b => ({ value: b.water / b.dose, weight: 1 })));
  const distance = (b: Basis) => Math.abs(b.water / b.dose - baseRatio) / baseRatio + Math.abs(b.grind - baseGrind) / 80;
  const template = usable.reduce((best, item) => distance(item) < distance(best) ? item : best);
  const flows = usable.flatMap(b => b.pours.flatMap(p => p.flow_rate && p.flow_rate > 0 ? [p.flow_rate] : []));
  const flow = flows.length ? round1(median(flows)) : null;
  const sum = source.pours.reduce((total, pour) => total + pour.grams, 0);
  // A hand recipe's own pours are used when they add up to its brew water.
  const ownPours = source.pours.length > 0 && source.pours.length <= 9 && Math.abs(sum - source.water!) <= source.water! * 0.03;
  const volumes = ownPours ? source.pours.map(pour => pour.grams * water / sum)
    : template.pours.map(pour => pour.volume! * water / template.water);
  const pours: GeneratedPour[] = volumes.map((volume, i) => {
    const borrowed = template.pours[Math.min(i, template.pours.length - 1)];
    const at = ownPours ? source.pours[i].at : null, next = ownPours ? source.pours[i + 1]?.at ?? null : null;
    const rate = borrowed.flow_rate ?? flow;
    // A published start time sets the wait before the next pour; otherwise the machine recipe's pause is used.
    const pause = at !== null && next !== null && rate ? Math.max(0, Math.round(next - at - volume / rate)) : borrowed.pause_seconds ?? null;
    return { volume: Math.max(1, Math.round(volume)), temperature, flow_rate: rate ?? null, pause_seconds: pause, pattern_code: borrowed.pattern_code ?? null };
  });
  pours[pours.length - 1].volume = water - pours.slice(0, -1).reduce((total, pour) => total + pour.volume, 0);
  const timed = pours.every(p => p.flow_rate !== null && p.flow_rate > 0 && p.pause_seconds !== null);
  const seconds = timed ? Math.round(pours.reduce((total, p) => total + p.volume / p.flow_rate! + p.pause_seconds!, 0)) : null;
  const manualIce = source.sourceBrew.manual?.ice_grams;
  const ownIce = iced && !!manualIce;
  const ice = !iced ? null : ownIce ? Math.round(manualIce! * (scaled ? dose / source.dose! : 1))
    : Math.max(0, Math.round(dose * (HOT_RATIO - water / dose) / 5) * 5);
  const result: GeneratedXBloom = {
    model: preferences.model, cup: preferences.cup, serving: iced ? 'iced' : 'hot',
    dose, water, ratio: Math.round(water / dose * 10) / 10, grind: clamp(baseGrind, limits.grind), temperature, pours, seconds,
    templateId: template.id, sourceIds: usable.map(b => b.id), basis: 'coffee', ice, invented: false, favored: 0,
    provenance: { grind: 'published', temperature: source.temperature ? 'published' : 'estimate', ratio: 'published',
      pours: ownPours && !scaled ? 'published' : 'estimate', seconds: 'estimate' },
    tasteShift: { grind: 0, temperature: 0 },
    convertedFrom: { id: source.id, title: source.title, scaled, ownPours, ownIce },
  };
  validateGenerated(result);
  return result;
}
