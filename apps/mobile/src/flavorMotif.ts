import { flavorSearchVocabulary, flavorTranslations } from './core/flavor-vocabulary';

/** What a tasting note looks like while we search for it. */
export type MotifKind = 'coconut' | 'chocolate' | 'berry' | 'citrus' | 'flower' | 'nut' | 'syrup' | 'fruit';
export type FlavorMotif = { kind: MotifKind; color: string; note: string; noteAr: string };

const KINDS: Record<string, [MotifKind, string]> = {
  coconut: ['coconut', '#7A4A2B'],
  chocolate: ['chocolate', '#5A3221'], cocoa: ['chocolate', '#6B3F2A'], 'dark chocolate': ['chocolate', '#3F2317'], 'milk chocolate': ['chocolate', '#8A5A3C'],
  strawberry: ['berry', '#D9434E'], raspberry: ['berry', '#C2315F'], cherry: ['berry', '#A81F35'], blueberry: ['berry', '#4B5FB5'],
  blackberry: ['berry', '#3B2A55'], berry: ['berry', '#B23A6B'], berries: ['berry', '#B23A6B'], grape: ['berry', '#6C3F8C'], blackcurrant: ['berry', '#3B2A55'],
  orange: ['citrus', '#F08A24'], lemon: ['citrus', '#F2CF3B'], citrus: ['citrus', '#F0A53A'], lime: ['citrus', '#9CC23F'],
  grapefruit: ['citrus', '#F07A6A'], mandarin: ['citrus', '#F08A24'], tangerine: ['citrus', '#F08A24'], bergamot: ['citrus', '#D8C53A'],
  jasmine: ['flower', '#FFFFFF'], floral: ['flower', '#F4B6CF'], rose: ['flower', '#E7799B'], lavender: ['flower', '#A892D9'], hibiscus: ['flower', '#D9436B'],
  hazelnut: ['nut', '#A46A3C'], almond: ['nut', '#C89A6A'], pistachio: ['nut', '#A9B56A'], nutty: ['nut', '#A46A3C'], walnut: ['nut', '#8A5A3C'], peanut: ['nut', '#C89A6A'],
  caramel: ['syrup', '#D9912F'], honey: ['syrup', '#E9B23A'], toffee: ['syrup', '#B8742B'], 'brown sugar': ['syrup', '#A8672B'], 'maple syrup': ['syrup', '#B8742B'], vanilla: ['syrup', '#F0DFA8'],
  peach: ['fruit', '#F5A572'], mango: ['fruit', '#F2B33A'], pineapple: ['fruit', '#EBCB3F'], banana: ['fruit', '#F0D548'], 'passion fruit': ['fruit', '#8A4F9A'],
  apricot: ['fruit', '#F2A04F'], apple: ['fruit', '#C9413C'], pear: ['fruit', '#B9C55A'], fruity: ['fruit', '#E86A5A'], tropical: ['fruit', '#F2B33A'], plum: ['fruit', '#7A3A6B'],
};

const fold = (value: string) => value.toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[ـًٌٍَُِّْٰ]/g, '').replace(/\s+/g, ' ').trim();
// Longest names first, so جوز الهند is coconut before جوز can be a walnut.
const ALIASES = flavorSearchVocabulary.flatMap(group => {
  const canonical = group.find(alias => KINDS[alias]);
  return canonical ? group.map(alias => ({ alias: fold(alias), canonical })) : [];
}).filter(entry => entry.alias.length > 2).sort((a, b) => b.alias.length - a.alias.length);

/** The tasting notes in the text that have their own picture, in the order written (three at most). */
export function flavorMotifs(text: string | null | undefined): FlavorMotif[] {
  let rest = ' ' + fold(text ?? '') + ' ';
  if (rest.length < 5) return [];
  const found: { at: number; canonical: string }[] = [];
  for (const { alias, canonical } of ALIASES) {
    for (let at = rest.indexOf(alias); at >= 0; at = rest.indexOf(alias, at + 1)) {
      // Latin names must be whole words: "pear" is not inside "appearance".
      if (/^[a-z ]+$/.test(alias) && (/[a-z]/.test(rest[at - 1] ?? '') || /[a-z]/.test(rest[at + alias.length] ?? ''))) continue;
      rest = rest.slice(0, at) + ' '.repeat(alias.length) + rest.slice(at + alias.length);
      if (!found.some(f => f.canonical === canonical)) found.push({ at, canonical });
    }
  }
  return found.sort((a, b) => a.at - b.at).slice(0, 3).map(({ canonical }) => {
    const [kind, color] = KINDS[canonical];
    return { kind, color, note: canonical, noteAr: flavorTranslations[canonical] ?? canonical };
  });
}
export const flavorMotif = (text: string | null | undefined): FlavorMotif | null => flavorMotifs(text)[0] ?? null;

/** A search that names espresso (any common Arabic spelling) is drawn as a shot being pulled. */
export const namesEspresso = (text: string | null | undefined) => /espresso|اسبو?ر[يو]?سو/.test(fold(text ?? ''));

/** How long a search by tasting note keeps its animation on screen, so one
 * full pass is seen even when the answer comes back at once. */
export function flavorShowMs(text: string | null | undefined): number {
  const motif = flavorMotif(text);
  return motif ? (motif.kind === 'coconut' ? 2300 : 1500) : namesEspresso(text) ? 1600 : 0;
}
export const holdSince = (started: number, ms: number) => {
  const left = ms - (Date.now() - started);
  return left > 0 ? new Promise<void>(resolve => setTimeout(resolve, left)) : Promise.resolve();
};
