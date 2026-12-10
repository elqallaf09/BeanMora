import { flavorTranslations as labels } from "./core/flavor-vocabulary";
import { safeUrl } from "./guards";

export const SENSORY_KEYS = [
  "acidity",
  "sweetness",
  "body",
  "fermentation",
] as const;
export type SensoryKey = (typeof SENSORY_KEYS)[number];
export const PERSONALITY_KEYS = ["acidity", "sweetness", "body"] as const;
export interface SensoryValue {
  value: number;
  max: number;
}
export interface CoffeeSensoryData {
  sourceUrl: string | null;
  acidity?: SensoryValue;
  sweetness?: SensoryValue;
  body?: SensoryValue;
  fermentation?: SensoryValue;
  roast?: SensoryValue;
  descriptions?: Partial<Record<SensoryKey, { en: string; ar: string }>>;
}

/** A full personality needs tasting notes and each core attribute from a source. */
export function missingPersonalityAttributes(
  sensory?: CoffeeSensoryData,
): (typeof PERSONALITY_KEYS)[number][] {
  return PERSONALITY_KEYS.filter(
    (key) =>
      !safeUrl(sensory?.sourceUrl) ||
      (!sensory?.[key] && !sensory?.descriptions?.[key]),
  );
}
export function hasCompletePersonality(
  notes: string[],
  sensory?: CoffeeSensoryData,
): boolean {
  return (
    notes.some((note) => note.trim()) &&
    missingPersonalityAttributes(sensory).length === 0
  );
}

/** Keep the roaster's original scale. A flavor word never supplies an intensity. */
export function readSensory(
  value: unknown,
  legacy: { acidity?: unknown; sweetness?: unknown; body?: unknown } = {},
  legacySource?: string | null,
): CoffeeSensoryData {
  const row =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const sourceUrl = safeUrl(row.source_url) || safeUrl(legacySource);
  const result: CoffeeSensoryData = { sourceUrl };
  if (!sourceUrl) return result;
  const descriptions: NonNullable<CoffeeSensoryData["descriptions"]> = {};
  for (const key of SENSORY_KEYS) {
    const raw = row[`${key}_description`];
    const translated = row[`${key}_description_ar`];
    if (typeof raw === "string" && raw.trim())
      descriptions[key] = {
        en: raw.trim().slice(0, 160),
        ar:
          typeof translated === "string" && translated.trim()
            ? translated.trim().slice(0, 160)
            : raw.trim().slice(0, 160),
      };
  }
  if (Object.keys(descriptions).length) result.descriptions = descriptions;
  const scale = typeof row.scale_max === "number" ? row.scale_max : NaN;
  for (const key of [...SENSORY_KEYS, "roast"] as const) {
    const raw =
      row[key] ??
      (key === "acidity" || key === "sweetness" || key === "body"
        ? legacy[key]
        : undefined);
    const structured =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : null;
    const n = structured ? structured.value : raw;
    const max = structured
      ? (structured.max ?? structured.scale_max ?? scale)
      : row[key] !== undefined
        ? scale
        : 5;
    if (
      typeof n === "number" &&
      typeof max === "number" &&
      Number.isFinite(n) &&
      Number.isInteger(max) &&
      max >= 2 &&
      max <= 10 &&
      n >= 0 &&
      n <= max
    )
      result[key] = { value: n, max };
  }
  return result;
}

const normalize = (v: string) =>
  v
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه");
export type FlavorArt =
  | "citrus"
  | "flower"
  | "peach"
  | "berry"
  | "darkberry"
  | "strawberry"
  | "apple"
  | "grape"
  | "fruit"
  | "honey"
  | "chocolate"
  | "nut"
  | "caramel"
  | "spice"
  | "tropical"
  | "tea"
  | "wine"
  | "bean";
export function flavorArt(note: string): FlavorArt {
  const n = normalize(note);
  if (
    /citrus|lemon|lime|orange|grapefruit|bergamot|yuzu|حمضيات|ليمون|برتقال|جريب|يوسفي/.test(
      n,
    )
  )
    return "citrus";
  if (
    /floral|flower|jasmine|rose|hibiscus|زهور|ازهار|ياسمين|ورد|كركديه/.test(n)
  )
    return "flower";
  if (/peach|apricot|nectarine|mango|stone fruit|خوخ|دراق|مشمش|مانجو/.test(n))
    return "peach";
  if (/kiwi|pineapple|passion|guava|lychee|banana|coconut|papaya|tropical|كيوي|اناناس|باشن|جوافه|ليتشي|موز|جوز الهند|بابايا|استوائي/.test(n))
    return "tropical";
  if (/\btea\b|earl grey|chamomile|شاي|بابونج/.test(n)) return "tea";
  if (/wine|\brum\b|whisk|liqueur|ferment|نبيذ|مخمر|ويسكي/.test(n)) return "wine";
  if (/honey|maple|syrup|molasses|\bdates?\b|عسل|قيقب|شراب|دبس|تمر/.test(n)) return "honey";
  if (/chocolate|cocoa|cacao|شوكولا|كاكاو/.test(n)) return "chocolate";
  if (
    /nut|almond|hazelnut|pecan|pistachio|walnut|مكسر|لوز|بندق|فستق|جوز/.test(n)
  )
    return "nut";
  if (/caramel|toffee|butterscotch|brown sugar|كراميل|توفي|سكر بني/.test(n))
    return "caramel";
  if (/spic|cinnamon|cardamom|clove|توابل|قرفه|هيل|قرنفل/.test(n))
    return "spice";
  // Each fruit family gets its own drawing; cherries keep the cherry.
  if (/cherr|كرز/.test(n)) return "berry";
  if (/strawberr|فراول/.test(n)) return "strawberry";
  if (/berr|currant|توت|كشمش/.test(n)) return "darkberry";
  if (/grape|raisin|plum|prune|عنب|زبيب|برقوق/.test(n)) return "grape";
  if (/apple|pear|تفاح|كمثر|اجاص/.test(n)) return "apple";
  if (/fruit|jam|فواكه|فاكهه|مرب[يى]/.test(n)) return "fruit";
  return "bean";
}

export function flavorLabel(note: string, ar: boolean): string {
  const clean = note.trim();
  return ar
    ? (labels[clean.toLowerCase()] ?? clean)
    : (Object.entries(labels).find(
        ([, value]) => normalize(value) === normalize(clean),
      )?.[0] ?? clean);
}

export function flavorDisplay(note:string,locale:Locale):string {
  if(locale==='ar'||locale==='en')return flavorLabel(note,locale==='ar');
  const english=flavorLabel(note,false),key=english.toLowerCase();
  const translated=uiMessage(locale,key);
  return translated===key?english:translated;
}

/** Recover the publisher's written notes, never intensity scores or inferred flavors. */
export function publishedFlavorNotes(
  direct: (string[] | undefined)[],
  descriptions: (string | null | undefined)[],
): string[] {
  const clean = (notes: string[]) =>
    [...new Set(notes.map((note) => note.trim()).filter(Boolean))].slice(0, 20);
  for (const notes of direct) {
    if (notes?.length) {
      const values = clean(notes);
      if (values.length) return values;
    }
  }
  const split = (text: string) => clean(text.split(/[,،]|\s+and\s+/i));
  for (const description of descriptions) {
    if (!description) continue;
    const labeled =
      description.match(
        /\b(?:(?:tasting|flavou?r)\s+)?notes(?:\s*\([^)]{1,80}\)|\s+(?:as stated(?: by [^:.;\n]{1,60})?|on the product page|per [^:.;\n]{1,60}))?\s*(?::|：|\bof\b|["“])\s*([^.;\n"”]+)/i,
      ) ??
      description.match(/\bflavou?r\s*[:：]\s*([^.;\n]+)/i) ??
      description.match(
        /(?:إيحاءات|ايحاءات|نكهات)(?:\s+(?:النكهة|النكهه|البن|القهوة))?(?:\s+(?:بحسب|حسب)\s+[^:：.;\n]{1,60})?\s*[:：]\s*([^.;\n]+)/,
      );
    if (labeled?.[1]) return split(labeled[1]);
    // Several reviewed roasters open their description with a plain flavor list.
    // Only accept a complete comma-separated list of recognizable flavor words.
    const first = split(description.split(/[.;\n]/)[0]);
    const leading = first.filter(
      (note) => !/\b(?:acidity|sweetness|body|fermentation)\b/i.test(note),
    );
    if (
      first.length > 1 &&
      leading.length &&
      leading.every(
        (note) =>
          note.length <= 60 &&
          !/\b(?:no|not|notes|coffee|roast|lot|origin|process|published|stated|altitude|intensity|scale)\b/i.test(
            note,
          ) &&
          (flavorArt(note) !== "bean" ||
            /vanilla|tea|chamomile|lavender|melon|lychee|mandarin|pineapple|date|raisin|sugar|winegum|\bfig\b|فانيلا|شاي|بابونج|لافندر|شمام|ليتشي|اناناس|أناناس|تمر|زبيب|سكر/i.test(
              note,
            )),
      )
    )
      return leading;
  }
  return [];
}
import {uiMessage, type Locale} from './localeText';
