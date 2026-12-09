import { readFileSync, writeFileSync } from 'node:fs';
const pairs = [
  ['../../../src/lib/app-locales.ts', '../src/core/app-locales.ts'],
  ['../../../src/lib/account-country-names.ts', '../src/core/account-country-names.ts'],
  ['../../../src/lib/account-profile.ts', '../src/core/account-profile.ts'],
  ['../../../src/lib/account-countries.ts', '../src/core/account-countries.ts'],
  ['../../../src/lib/community-social.ts', '../src/core/community-social.ts'],
  ['../../../src/lib/grinder-context.ts', '../src/core/grinder-context.ts'],
  ['../../../src/lib/search/coffee-name-aliases.ts', '../src/core/coffee-name-aliases.ts'],
  ['../../../src/lib/search/coffee-label-vocabulary.ts', '../src/core/coffee-label-vocabulary.ts'],
  ['../../../src/lib/search/flavor-vocabulary.ts', '../src/core/flavor-vocabulary.ts'],
  ['../../../src/lib/search/multilingual-vocabulary.ts', '../src/core/multilingual-vocabulary.ts'],
  ['../../../src/lib/coffee-curriculum.ts', '../src/core/coffee-curriculum.ts'],
  ['../../../src/lib/coffee-practical-content.json', '../src/core/coffee-practical-content.json'],
  ['../../../src/lib/coffee-practical-guidance.ts', '../src/core/coffee-practical-guidance.ts'],
  ['../../../src/lib/coffee-knowledge.ts', '../src/core/coffee-knowledge.ts'],
  ['../../../src/lib/coffee-knowledge-basics.ts', '../src/core/coffee-knowledge-basics.ts'],
  ['../../../src/lib/coffee-lesson-content.ts', '../src/core/coffee-lesson-content.ts'],
  ['../../../src/lib/espresso-control-advice.ts', '../src/core/espresso-control-advice.ts'],
  ['../../../src/lib/local-coffee-assistant.ts', '../src/core/local-coffee-assistant.ts'],
  ['../../../src/lib/coffee-assistant.ts', '../src/core/coffee-assistant.ts'],
  ['../../../src/lib/coffee-conversations.ts', '../src/core/coffee-conversations.ts'],
  ['../../../src/lib/catalog-comments.ts', '../src/core/catalog-comments.ts'],
  ['../../../src/lib/member-social.ts', '../src/core/member-social.ts'],
  ['../../../src/lib/equipment-facts.ts', '../src/core/equipment-facts.ts'],
  ['../../../src/lib/catalog-names.ts', '../src/core/catalog-names.ts'],
  ['../../../src/lib/catalog-foreign-titles.ts', '../src/core/catalog-foreign-titles.ts'],
  ['../../../src/lib/capsules.ts', '../src/core/capsules.ts'],
  ['../../../src/lib/owned-inventory.ts', '../src/core/owned-inventory.ts'],
  ['../../../src/lib/member-contributions.ts', '../src/core/member-contributions.ts'],
  ['../../../src/lib/content-media.ts', '../src/core/content-media.ts'],
  ['../../../src/lib/legal-content.ts', '../src/core/legal-content.ts'],
  ['../../../src/lib/secure-session-storage.ts', '../src/core/secure-session-storage.ts'],
  ['../../../src/lib/browser-session-storage.ts', '../src/core/browser-session-storage.ts'],
  ['../../../src/lib/recommendations/engine.ts', '../src/core/engine.ts'],
  ['../../../src/lib/brewing/outcome.ts', '../src/core/outcome.ts'],
  ['../../../src/lib/search/deepSearch.ts', '../src/core/deepSearch.ts'],
  ['../../../src/lib/account-deletion.ts', '../src/core/account-deletion.ts'],
  ['../../../src/lib/native-oauth-callback.ts', '../src/core/native-oauth-callback.ts'],
];
for (const [source, destination] of pairs) {
  const sourceUrl = new URL(source, import.meta.url);
  const targetUrl = new URL(destination, import.meta.url);
  const raw = readFileSync(sourceUrl, 'utf8');
  const adapted = source.endsWith('/member-contributions.ts')
    ? raw.replace('./recommendations/engine', './engine')
    : /deepSearch\.ts$/.test(source) ? raw.replace('../catalog-names', './catalog-names') : /grinder-context\.ts$/.test(source) ? raw.replace('./brewing/outcome', './outcome') : raw;
  const content = /(?:coffee-assistant|coffee-knowledge|coffee-lesson-content|coffee-practical-guidance|espresso-control-advice)\.ts$/.test(source) ? adapted.replace(/(['"])\.\/search\/(deepSearch|flavor-vocabulary)\1/g, '$1./$2$1') : adapted;
  if (process.argv.includes('--check')) {
    if (readFileSync(targetUrl, 'utf8') !== content) throw new Error('Shared core drift: run npm run sync:core in apps/mobile');
  } else writeFileSync(targetUrl, content);
}
console.log('Mobile recommendation and outcome modules match the web core.');
