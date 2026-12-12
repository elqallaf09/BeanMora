import type { CoffeeItem } from './data';
import { countryLabel, type RoasterItem } from './catalog';
import type { Locale } from './copy';
import { deepSearchText } from './core/deepSearch';

// Catalog records are immutable. A refresh or language change supplies new records.
// Weak keys allow old snapshots to be reclaimed and let screens share the index.
const documents = new WeakMap<CoffeeItem, string>();
export function indexedCoffeeSearchDocument(coffee: CoffeeItem): string {
  const cached = documents.get(coffee);
  if (cached !== undefined) return cached;
  const indexed = deepSearchText(coffeeSearchDocument(coffee));
  documents.set(coffee, indexed);
  return indexed;
}

export function coffeeSearchDocument(coffee: CoffeeItem): string {
  return [
    coffee.searchDocument,
    coffee.name,
    coffee.roaster,
    coffee.origin,
    coffee.description,
    coffee.process,
    coffee.variety,
    ...coffee.flavors,
    // "جبلة اسبريسو" means the roaster's coffees that suit espresso: the brew
    // methods a coffee suits are searchable words too, in their usual spellings.
    ...coffee.methods.map(method => METHOD_WORDS[method]),
  ]
    .filter(Boolean)
    .join(' ');
}
const METHOD_WORDS: Partial<Record<string, string>> = {
  espresso: 'espresso إسبريسو اسبريسو اسبرسو اسبورسو',
  v60: 'v60 في60 filter فلتر تقطير',
  xbloom: 'xbloom اكس بلوم إكس بلوم',
};

const roasterDocuments = new WeakMap<RoasterItem, Map<Locale, string>>();
export function indexedRoasterSearchDocument(roaster: RoasterItem, locale: Locale): string {
  let localized = roasterDocuments.get(roaster);
  if (!localized) { localized = new Map(); roasterDocuments.set(roaster, localized); }
  const cached = localized.get(locale);
  if (cached !== undefined) return cached;
  const indexed = deepSearchText([
    roaster.searchDocument, roaster.name, roaster.description, countryLabel(roaster.country, locale),
  ].join(' '));
  localized.set(locale, indexed);
  return indexed;
}
