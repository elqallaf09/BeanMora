import { normalizeSearch } from './core/deepSearch';
import { coffeeOrigins, coffeeVarieties, coffeeProcesses, coffeeRoasts } from './core/coffee-label-vocabulary';
import { flavorSearchVocabulary } from './core/flavor-vocabulary';
import type { CoffeeItem } from './data';

export type CoffeeLabel = { name: string; origin: string; variety: string; process: string; roast: string; notes: string };
export const emptyCoffeeLabel = (): CoffeeLabel => ({ name: '', origin: '', variety: '', process: '', roast: '', notes: '' });
const normalized = (text: string) => normalizeSearch(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const contains = (text: string, term: string) => (' ' + normalized(text) + ' ').includes(' ' + normalized(term) + ' ');
function found(text: string, groups: readonly (readonly string[])[]): string[] {
  return groups.filter(g => g.some(t => contains(text, t))).map(g => g[0]);
}
const headings = {
  name: 'coffee(?: name)?|name|اسم البن|اسم القهوة|الاسم',
  origin: 'origin|country|منشأ|المنشأ|المنشا|بلد المنشأ|بلد|الدولة|البلد',
  variety: 'variet(?:y|al|ies)|السلالة|سلالة|الصنف',
  process: 'process(?:ing)?|المعالجة|معالجة',
  roast: 'roast(?: level)?|التحميص|تحميص|درجة التحميص',
  notes: '(?:tasting |flavou?r )?notes|flavou?rs?|الإيحاءات|الايحاءات|إيحاءات|ايحاءات|النكهات|نكهات',
} as const;
const heading = new RegExp(`^(?:${Object.values(headings).join('|')})(?:\\s*[:：|–-]|$)`, 'iu');
const packaging = /roast(?:ed|ery|ing|ers?)|address|street|specialty|speciality|net weight|produced|packed|factory|since|www\.|https?:|@|محمصة|محمصه|العنوان|هاتف|تحميص|قهوة مختصة|تاريخ|الوزن|إنتاج|انتاج|مصنع/iu;
export function singleCoffeeOrigin(text: string): string {
  const origins = found(text, coffeeOrigins);
  return origins.length === 1 ? origins[0] : '';
}

// The field also accepts a roaster name. Suggest a country only when the
// coffee name starts with a literal origin, such as “يمني حراز”.
export function originFromCoffeeName(name: string): string {
  if (packaging.test(name) || /blend|خلطة|مزيج/iu.test(name)) return '';
  const title = normalized(name).replace(/^(?:بن |البن |قهوه |coffee )/u, '');
  const origin = singleCoffeeOrigin(title);
  const aliases = coffeeOrigins.find(([country]) => country === origin);
  return aliases?.some(alias => (title + ' ').startsWith(normalized(alias) + ' ')) ? origin : '';
}
const cleanOcrLine = (value: string) => value.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '').replace(/\s+/g, ' ').trim()
  .replace(/^(مزيج|خلطة)(?=ال\p{Script=Arabic})/u, '$1 ');
function recoverFlavorToken(token: string): string | null {
  const value = normalized(token);
  // A long OCR token inside a confirmed tasting-note list may lose a couple
  // of letters. Short/ambiguous words and every identity field stay literal.
  if (!/^[a-z]{8,20}$/u.test(value)) return null;
  const distance = (a: string, b: string) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 0; i < a.length; i++) {
      const next = [i + 1];
      for (let j = 0; j < b.length; j++) next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (a[i] === b[j] ? 0 : 1)));
      row = next;
    }
    return row[b.length];
  };
  const candidates = new Set(flavorSearchVocabulary.filter(group => group.some(alias => {
    const target = normalized(alias);
    return /^[a-z]{8,20}$/u.test(target) && target.slice(0, 2) === value.slice(0, 2)
      && Math.abs(target.length - value.length) <= 1 && distance(value, target) <= 2;
  })).map(group => group[0]));
  if (candidates.size !== 1) return null;
  const result = [...candidates][0];
  return /^[A-Z]/u.test(token) ? result.charAt(0).toUpperCase() + result.slice(1) : result;
}
/** Reject short OCR debris such as "SE oe" instead of presenting it as a coffee name. */
export function plausibleCoffeeName(value: string): boolean {
  const words = value.match(/[\p{L}\p{M}]+/gu) ?? [];
  const letters = words.join('');
  return letters.length >= 4 && words.some(w => w.length >= 3)
    && letters.length / Math.max(1, value.replace(/\s/g, '').length) >= 0.65
    && !packaging.test(value) && !heading.test(value) && value.length <= 160
    && !/[|\\/=:;]/u.test(value)
    && words.every(word => word.length >= 3 || /^(?:el|la|lo|las|los|de|del|di|da|do|al|of|بن|أبو|ابو)$/iu.test(word))
    && !(/\p{Script=Arabic}/u.test(value) && /[a-z]/iu.test(value));
}
/** Literal extraction only. No origin, flavor or catalog identity is guessed. */
export function readCoffeeLabel(text: string, titles: readonly string[] = []): CoffeeLabel {
  const lines = text.slice(0, 20000).split(/\r?\n/).map(cleanOcrLine).filter(Boolean);
  const labeled = (key: keyof typeof headings) => {
    const pattern = new RegExp(`^(?:${headings[key]})\\s*(?:[:：|–-]\\s*|$)(.*)$`, 'iu');
    // RTL layout can place the value before its heading in OCR reading order.
    const reversed = new RegExp(`^(.+?)\\s*[:：|–-]\\s*(?:${headings[key]})$`, 'iu');
    const index = lines.findIndex(l => pattern.test(l) || reversed.test(l));
    if (index < 0) return '';
    const reverseValue = lines[index].match(reversed)?.[1]?.trim();
    if (reverseValue) return reverseValue;
    const inline = lines[index].match(pattern)?.[1]?.trim();
    if (inline) return inline;
    const next = lines[index + 1];
    return next && !heading.test(next) && !packaging.test(next) ? next : '';
  };
  const standaloneFlavor = (line: string) => flavorSearchVocabulary.some(group => group.some(alias => normalized(line) === normalized(alias)));
  const literalProcess = labeled('process');
  const explicitNotes = labeled('notes');
  const noteLines = lines.filter(line => !heading.test(line) && !packaging.test(line) && line !== literalProcess
    && (standaloneFlavor(line) || (/[,،;·•–—-]/u.test(line) && found(line, flavorSearchVocabulary).length >= 2)));
  // Keep wrapped tasting notes together. A bare Honey/عسل is a flavor, not
  // processing evidence. Match aliases to avoid duplicating bilingual notes.
  const seenNotes = new Set(found(explicitNotes, flavorSearchVocabulary));
  const extraNotes = noteLines.filter(line => line !== explicitNotes)
    .flatMap(line => standaloneFlavor(line) ? [line] : line.split(/\s*[,،;·•–—-]\s*/u).slice(0, 12)
      .flatMap(token => standaloneFlavor(token) ? [token] : recoverFlavorToken(token) || [])).filter(line => {
    const flavors = found(line, flavorSearchVocabulary), fresh = flavors.some(f => !seenNotes.has(f));
    flavors.forEach(f => seenNotes.add(f)); return fresh;
  });
  const notes = [explicitNotes, ...extraNotes].filter(Boolean).join(', ');
  const originLine = labeled('origin');
  // Coconut (جوز الهند) is a taste, not evidence that the beans grew in India.
  const originText = originLine || lines.filter(l => !packaging.test(l) && l !== explicitNotes && !noteLines.includes(l) && !standaloneFlavor(l)
    && !/notes|إيحاءات|ايحاءات|نكهات/iu.test(l)).join(' ');
  const origin = singleCoffeeOrigin(originText);
  // Branded fermentation is a literal label value, never equated with honey
  // processing or anaerobic processing without those words on the package.
  const fermentation = lines.map(l => l.match(/\b(?:[a-z]+(?:\s+[a-z]+){0,3}\s+)?fermentation\b/iu)?.[0]
    || l.match(/تخمير\s+[\p{Script=Arabic}\p{M}]+(?:\s+[\p{Script=Arabic}\p{M}]+){0,3}/u)?.[0]).find(Boolean) || '';
  const processLine = literalProcess || fermentation || lines.find(l => !noteLines.includes(l) && l !== explicitNotes
    && found(l, coffeeProcesses).length && !/notes|إيحاءات|ايحاءات|نكهات|[,،]/iu.test(l)) || '';
  const roastLine = labeled('roast') || lines.find(l => /roast|تحميص/iu.test(l) && !packaging.test(l.replace(/roast|تحميص/iu,''))) || '';
  const varietyLine = labeled('variety');
  const varieties = varietyLine ? found(varietyLine, coffeeVarieties) : coffeeVarieties
    .filter(group => group[0] !== 'Java' && lines.some(line => group.some(alias => normalized(line) === normalized(alias))))
    .map(group => group[0]);
  const processes = found(processLine, coffeeProcesses), roasts = found(roastLine, coffeeRoasts);
  const explicitName = labeled('name');
  const roasterNames = new Set<number>();
  lines.forEach((line, index) => {
    if (/^(?:roastery|roasters?|محمصة|محمصه)$/iu.test(line) && index > 0) roasterNames.add(index - 1);
  });
  // A logo alone is not evidence of a coffee name. A spatially confirmed title
  // inside the label also works for blends that state no growing country.
  const isTitle = (line: string, index: number) => plausibleCoffeeName(line) && !roasterNames.has(index)
    && !/[:：]|^\d|fermentation|تخمير/iu.test(line) && line !== explicitNotes && !noteLines.includes(line) && line !== processLine && line !== roastLine && !standaloneFlavor(line)
    && ![...coffeeOrigins, ...coffeeVarieties].some(g => g.some(t => normalized(line) === normalized(t)))
    && !found(line, coffeeProcesses).length;
  const title = lines.find((line, index) => isTitle(line, index)
    && (found(line, coffeeOrigins).length === 1 || (index > 0 && coffeeOrigins.some(g => g.some(t => normalized(lines[index - 1]) === normalized(t))))));
  const countryIndex = lines.findIndex(line => found(line, coffeeOrigins).length === 1 && !packaging.test(line) && !noteLines.includes(line));
  const prominentTitle = lines.slice(0, countryIndex < 0 ? lines.length : countryIndex)
    .filter((line, index) => titles.map(cleanOcrLine).includes(line) && isTitle(line, index)).at(-1);
  const name = explicitName ? (plausibleCoffeeName(explicitName) ? explicitName : '') : title || prominentTitle || '';
  // Keep an explicitly labeled process even when it is absent from the small
  // normalization vocabulary (e.g. carbonic infusion). Do not invent an equivalent.
  return { name: name.slice(0, 160), origin, variety: varieties.join(', '),
    process: processes.length ? processes.join(', ') : (literalProcess || fermentation).slice(0, 160),
    roast: roasts.length === 1 ? roasts[0] : '', notes: notes.slice(0, 1000) };
}
export function coffeeLabelCandidates(text: string, coffees: CoffeeItem[]): CoffeeItem[] {
  const seen = new Set<string>();
  return coffees.filter(c => {
    const key = `${c.kind}:${c.id}`;
    if (seen.has(key)) return false;
    const matches = [c.name, c.localeContent?.en?.name, c.localeContent?.ar?.name].some(name => {
      if (!name || name.length < 8 || normalized(name).split(' ').length < 2) return false;
      return contains(text, name);
    });
    if (matches) seen.add(key);
    return matches;
  }).slice(0, 3);
}
export function hasCoffeeLabelFacts(label: CoffeeLabel): boolean {
  return Boolean(label.origin.trim() || label.variety.trim() || label.notes.trim());
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ARABIC_MONTHS = [['يناير', 'كانون الثاني'], ['فبراير', 'شباط'], ['مارس', 'آذار'], ['أبريل', 'ابريل', 'نيسان'], ['مايو', 'أيار'], ['يونيو', 'حزيران'],
  ['يوليو', 'تموز'], ['أغسطس', 'اغسطس', 'آب'], ['سبتمبر', 'أيلول'], ['أكتوبر', 'اكتوبر', 'تشرين الأول'], ['نوفمبر', 'تشرين الثاني'], ['ديسمبر', 'كانون الأول']];
/** Days since a roast date printed on a bag, or null when it cannot be read
 * with certainty. A date without a year is taken as its most recent past day. */
export function roastAgeDays(text: string, now = new Date()): number | null {
  const value = text.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).trim().toLowerCase();
  if (!value) return null;
  let year: number | null = null, month = -1, day = -1;
  let m = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) { year = +m[1]; month = +m[2] - 1; day = +m[3]; }
  else if ((m = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) { day = +m[1]; month = +m[2] - 1; year = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
  else {
    const named = MONTHS.findIndex(name => value.includes(name));
    const arabic = ARABIC_MONTHS.findIndex(names => names.some(name => value.includes(name)));
    month = named >= 0 ? named : arabic;
    const numbers = value.match(/\d+/g)?.map(Number) ?? [];
    day = numbers.find(n => n >= 1 && n <= 31) ?? -1;
    year = numbers.find(n => n >= 2000 && n <= 2100) ?? null;
  }
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let at = Date.UTC(year ?? now.getFullYear(), month, day);
  if (new Date(at).getUTCDate() !== day) return null;
  if (year === null && at > today) at = Date.UTC(now.getFullYear() - 1, month, day);
  const days = Math.round((today - at) / 86400000);
  return days >= 0 && days <= 365 ? days : null;
}
export type RoasterName = { en: string; ar: string };
const roasterCore = (value: string) => normalized(value)
  .replace(/\b(?:coffee|roast(?:ery|ers?|ing)?|company|co|specialty|speciality|the|cafe|lab)\b/gu, ' ')
  .replace(/(?:^|\s)(?:محمصه|محمصة|قهوه|قهوة|كوفي|كومباني|شركه|شركة|مختصه|مختصة)(?=\s|$)/gu, ' ')
  .replace(/\s+/g, ' ').trim();
/** Catalog roasters a printed (often stylised or cut) roaster name may be.
 * An exact core match comes first; names the reading is a short prefix of
 * (RAW → Rawi) or one letter away from are listed too, so the member picks. */
export function roasterCandidates(read: string, roasters: readonly RoasterName[]): RoasterName[] {
  const core = roasterCore(read);
  if (core.replace(/\s/g, '').length < 3) return [];
  const scored: [number, RoasterName][] = [];
  for (const roaster of roasters) {
    let best = 99;
    for (const name of [roaster.en, roaster.ar]) {
      const target = roasterCore(name);
      if (!target) continue;
      if (target === core) best = 0;
      else if (target.startsWith(core) && target.length - core.length <= 2 && !/\s/.test(target.slice(core.length))) best = Math.min(best, 1);
      else if (core.length >= 4 && Math.abs(target.length - core.length) <= 1) {
        let diff = 0; const [a, b] = target.length >= core.length ? [target, core] : [core, target];
        for (let i = 0, j = 0; i < a.length; i++, j++) { if (a[i] !== b[j]) { diff++; if (a.length !== b.length) j--; } }
        if (diff <= 1) best = Math.min(best, 2);
      }
    }
    if (best < 99) scored.push([best, roaster]);
  }
  return scored.sort((x, y) => x[0] - y[0]).slice(0, 3).map(([, roaster]) => roaster);
}
