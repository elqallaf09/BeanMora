import {prepareLocaleFixture,withLocaleRequire} from './locale-test-fixture.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
const root = new URL('../', import.meta.url);
const temp = mkdtempSync(tmpdir() + '/beanmora-data-');
mkdirSync(temp + '/core');
prepareLocaleFixture(temp);
for (const file of [
  'core/content-media.ts', 'core/equipment-facts.ts', 'catalog.ts', 'data.ts',
  'guards.ts', 'reviewedXBloomTemperatures.ts', 'reviewedXBloomTemperatures.json',
  'sourceBrew.ts',
  'manualBrew.ts',
  'sensory.ts','core/flavor-vocabulary.ts',
  'core/catalog-names.ts', 'core/catalog-foreign-titles.ts', 'localizedContent.ts',
  'foreignTitles.ts',
  'copy.ts',
  'localeText.ts', 'japaneseLabels.ts',
  'recipeDiscovery.ts',
  'recipeQuickFacts.ts',
  'brewStarter.ts',
  'catalogCache.ts',
  'core/engine.ts',
]) {
  const source = readFileSync(new URL('src/' + file, root), 'utf8');
  if (file.endsWith('.json')) {
    writeFileSync(temp + '/' + file + '.mjs', 'export default ' + JSON.stringify(JSON.parse(source)) + ';');
    continue;
  }
  const code = ts
    .transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    })
    .outputText.replace(/from (["'])(\.\/[^"']+)\1/g, "from '$2.mjs'");
  writeFileSync(temp + '/' + file.replace('.ts', '.mjs'), withLocaleRequire(file,code));
}
const { loadData, mapRecipe } = await import(
  pathToFileURL(temp + '/data.mjs').href
);

const { sourceBrew } = await import(
  pathToFileURL(temp + '/sourceBrew.mjs').href
);
test('manual source milliliters are displayed as milliliters without invented grams', () => {
  const row = { id: 'source-ml', title: 'Source V60', brew_method: 'v60', visibility: 'public', dose_grams: 20, water_grams: null, source_brew_parameters: { manual: { water_ml: 300 } } };
  const mapped = mapRecipe(row, 'ar');
  assert.equal(mapped.water, 300);
  assert.equal(mapped.waterUnit, 'ml');
  assert.equal(sourceBrew({ water_ml: 250, manual: { water_ml: 300 } }).water_ml, 250);
  for (const value of [0, -1, Infinity, 50000, '300']) assert.equal(sourceBrew({ manual: { water_ml: value } }).water_ml, undefined);
});
test('recipe author prefers the publisher-provided localized source name', () => {
  const row = { id: 'source-author', title: 'Source V60', brew_method: 'v60', visibility: 'public', source_author_name: 'Harenna Roastery', source_brew_parameters: { discovery: { creator_name: 'Harenna Roastery', creator_name_ar: 'محمصة هارينا' } } };
  assert.equal(mapRecipe(row, 'ar').author, 'محمصة هارينا');
  assert.equal(mapRecipe(row, 'en').author, 'Harenna Roastery');
});
test('source settings preserve explicit off flags and zero pattern without inventing missing values', () => {
  const source = sourceBrew({
    pours: [
      { volume: 38, pattern_code: 0, vibration_before: 0, vibration_after: 1 },
      { volume: 80, vibration_before: null, vibration_after: 4 },
    ],
  });
  assert.deepEqual(
    source.pours.map((p) => [
      p.pattern_code,
      p.vibration_before,
      p.vibration_after,
    ]),
    [
      [0, 0, 1],
      [null, null, null],
    ],
  );
  assert.equal(source.pours[1].flow_rate, null);
});
const {
  hasCompletePersonality,
  missingPersonalityAttributes,
  publishedFlavorNotes,
  readSensory,
} = await import(pathToFileURL(temp + '/sensory.mjs').href);
const { waterLabel, temperatureLabel } = await import(
  pathToFileURL(temp + '/manualBrew.mjs').href
);
const { recipeQuickFacts } = await import(
  pathToFileURL(temp + '/recipeQuickFacts.mjs').href
);
const { isGeneralBrewGuide } = await import(
  pathToFileURL(temp + '/brewStarter.mjs').href
);
const { validRecipe, encodeCatalog, decodeCatalog, mergeCatalog, CACHE_MAX_AGE, storageFits, catalogReadFailed, scheduleCatalogSave } = await import(pathToFileURL(temp + '/catalogCache.mjs').href);
function database(tables) {
  return {
    from(name) {
      const q = {
        select() {
          return q;
        },
        eq() {
          return q;
        },
        in() {
          return q;
        },
        or() {
          return q;
        },
        order() {
          return q;
        },
        limit() {
          return q;
        },
        then(done) {
          return Promise.resolve({
            data: tables[name] ?? [],
            error: null,
          }).then(done);
        },
      };
      return q;
    },
  };
}
const base = {
  id: 'bean',
  slug: 'bean',
  name_en: 'Real coffee',
  requires_review: false,
  is_published: true,
  roaster: { name_en: 'Roaster', logo_url: 'https://example.test/logo.png' },
  suitable_for_v60: true,
};
test('published flavor notes survive alternate source wording and empty direct arrays', async () => {
  for (const [description, expected] of [
    [
      'Flavour notes: orange, caramel, apple. 250g bag.',
      ['orange', 'caramel', 'apple'],
    ],
    [
      'Tasting notes as stated: peach, cantaloupe, lychee, white grapes, mandarine.',
      ['peach', 'cantaloupe', 'lychee', 'white grapes', 'mandarine'],
    ],
    [
      'Tasting notes as stated by the roaster: pomegranate, jasmine, almond, tangerine, honey.',
      ['pomegranate', 'jasmine', 'almond', 'tangerine', 'honey'],
    ],
    [
      'Aroma: caramel. Flavor: chocolate, nuts. Acidity: low.',
      ['chocolate', 'nuts'],
    ],
    [
      'Roaster states notes "Nutty, Floral, Sweet". Sold pre-ground.',
      ['Nutty', 'Floral', 'Sweet'],
    ],
    [
      'Roaster-stated tasting notes of berries, lavender and black tea.',
      ['berries', 'lavender', 'black tea'],
    ],
    [
      'Raspberry, yellow plum, chamomile, chocolate. Sweetness 4/5.',
      ['Raspberry', 'yellow plum', 'chamomile', 'chocolate'],
    ],
    [
      'Caramel, medium acidity, nuts, dark chocolate. Espresso roast.',
      ['Caramel', 'nuts', 'dark chocolate'],
    ],
    ['إيحاءات النكهة: شوكولاتة، لوز، كراميل.', ['شوكولاتة', 'لوز', 'كراميل']],
  ])
    assert.deepEqual(publishedFlavorNotes([[]], [description]), expected);
  assert.deepEqual(
    publishedFlavorNotes([[], ['jasmine']], ['Flavour notes: citrus.']),
    ['jasmine'],
  );
  assert.deepEqual(
    publishedFlavorNotes([], ['No process, notes or origin published.']),
    [],
  );
  assert.deepEqual(
    publishedFlavorNotes([], ['A fruity coffee, roast level not stated.']),
    [],
  );
  const data = await loadData(
    database({
      beans: [
        {
          ...base,
          flavors: [],
          description_en: 'Flavour notes: orange, caramel, apple.',
        },
      ],
    }),
    'ar',
    null,
  );
  assert.deepEqual(data.coffees[0].flavors, ['orange', 'caramel', 'apple']);
  assert.equal(data.coffees[0].sensory.acidity, undefined);
});
test('approved gallery photos are ordered and never replaced by roaster logos or unapproved assets', async () => {
  const data = await loadData(
    database({
      beans: [
        {
          ...base,
          image_url: 'https://example.test/unapproved.png',
          image_usage_status: 'rights_unknown',
          images: [
            {
              url: 'https://example.test/second.jpg',
              position: 2,
              image_usage_status: 'rights_confirmed', image_permission_ref: 'fixture-only-permission',
            },
            {
              url: 'https://example.test/first.jpg',
              position: 0,
              image_usage_status: 'rights_confirmed', image_permission_ref: 'fixture-only-permission',
            },
            {
              url: 'https://example.test/removed.jpg',
              position: -1,
              image_usage_status: 'removal_requested',
            },
          ],
        },
      ],
    }),
    'en',
    null,
  );
  assert.equal(data.coffees[0].imageUrl, 'https://example.test/first.jpg');
  assert.deepEqual(data.coffees[0].images, [
    'https://example.test/first.jpg',
    'https://example.test/second.jpg',
  ]);
  const empty = await loadData(database({ beans: [base] }), 'en', null);
  assert.equal(empty.coffees[0].imageUrl, null);
});
test('product origins come from the linked lot and unknown brew quantities stay unknown', async () => {
  const data = await loadData(
    database({
      roasted_products: [
        {
          ...base,
          id: 'product',
          lot: { origin_country: 'Bolivia', process: 'natural' },
          status: 'available',
        },
      ],
      recipes: [
        {
          id: 'recipe',
          title: 'Recipe',
          brew_method: 'xbloom',
          visibility: 'public',
          dose_grams: 18,
          water_grams: 288,
          water_temp_c: 92,
          total_time_seconds: 150,
        },
      ],
    }),
    'en',
    null,
  );
  assert.equal(data.coffees[0].origin, 'Bolivia');
  assert.equal(data.coffees[0].process, 'natural');
  assert.equal(data.recipes[0].temperature, 92);
  assert.equal(data.recipes[0].dose, 18);
  const empty = await loadData(
    database({
      recipes: [
        {
          id: 'recipe',
          title: 'Recipe',
          brew_method: 'v60',
          visibility: 'public',
          dose_grams: null,
          water_grams: null,
          water_temp_c: null,
          total_time_seconds: null,
        },
      ],
    }),
    'en',
    null,
  );
  assert.equal(empty.recipes[0].dose, null);
  assert.equal(empty.recipes[0].temperature, null);
});
test('bounded recipe reads disclose truncation at 200 records', async () => {
  const data = await loadData(
    database({
      recipes: Array.from({ length: 201 }, (_, i) => ({
        id: String(i),
        title: String(i),
        brew_method: 'v60',
        visibility: 'public',
      })),
    }),
    'en',
    null,
  );
  assert.equal(data.recipes.length, 200);
  assert.equal(data.limited, true);
});
test('coffee descriptions keep tasting information without catalog import implementation notes', async () => {
  const data = await loadData(
    database({
      beans: [
        {
          ...base,
          description_en:
            'Tasting notes: jasmine, honey. Altitude stated at 1600-1750 MASL (altitude_meters left null). Roast not mapped to roast_level. Pour over (V60) recommended.',
        },
      ],
    }),
    'en',
    null,
  );
  assert.equal(
    data.coffees[0].description,
    'Tasting notes: jasmine, honey. Pour over (V60) recommended.',
  );
});
test('recipe steps use the chosen language and manual gram pours retain their units and times', () => {
  const row = {
    id: 'recipe',
    title: 'Recipe',
    brew_method: 'chemex',
    visibility: 'public',
    dose_grams: 25,
    water_grams: 400,
    steps: [
      {
        step_number: 1,
        title: 'Bloom',
        title_ar: 'التزهير',
        description: 'Wet coffee',
        description_ar: 'بلّل البن',
      },
    ],
    pours: [
      {
        pour_number: 2,
        water_grams: '350',
        start_at_seconds: 30,
        is_bloom: false,
      },
      { pour_number: 1, water_grams: 50, start_at_seconds: 0, is_bloom: true },
    ],
    source_brew_parameters: { manual: { scalable: true } },
  };
  assert.equal(mapRecipe(row, 'ar').steps[0].description, 'بلّل البن');
  assert.equal(mapRecipe(row, 'en').steps[0].description, 'Wet coffee');
  assert.deepEqual(mapRecipe(row, 'en').pours[0], {
    number: 1,
    grams: 50,
    at: 0,
    bloom: true,
  });
  assert.equal(mapRecipe(row, 'ar').sourceBrew.manual.scalable, true);
});
test('sensory intensity needs provenance and an explicit original scale, never a flavor inference', async () => {
  assert.deepEqual(
    readSensory({ source_url: 'https://example.test/coffee', acidity: 3 }),
    { sourceUrl: 'https://example.test/coffee' },
  );
  assert.deepEqual(readSensory({ scale_max: 5, acidity: 3 }), {
    sourceUrl: null,
  });
  assert.deepEqual(
    readSensory({
      source_url: 'javascript:alert(1)',
      scale_max: 5,
      acidity: 3,
    }),
    { sourceUrl: null },
  );
  const profile = readSensory({
    source_url: 'https://example.test/coffee',
    scale_max: 10,
    acidity: 8.5,
    sweetness: 11,
    body: -1,
  });
  assert.deepEqual(profile.acidity, { value: 8.5, max: 10 });
  assert.equal(profile.sweetness, undefined);
  assert.equal(profile.body, undefined);
  const data = await loadData(
    database({
      beans: [{ ...base, acidity_level: 4, flavors: [{ flavor: 'Citrus' }] }],
    }),
    'en',
    null,
  );
  assert.equal(data.coffees[0].sensory.acidity, undefined);
});
test('publisher images need confirmed rights and a permission reference, not just a source link', async () => {
  const gallery = { url: 'https://example.test/art.jpg', position: 0, image_usage_status: 'source_linked' };
  const coffee = { ...base, source_url: 'https://example.test/coffee', image_kind: 'product_artwork' };
  for (const image of [gallery, {...gallery,image_usage_status:'rights_confirmed'}, {...gallery,image_usage_status:'rights_confirmed',image_permission_ref:' '}]) {
    const data = await loadData(database({beans:[{...coffee,images:[image]}]}),'en',null);
    assert.equal(data.coffees[0].imageUrl,null);
  }
  const licensed = {...gallery,image_usage_status:'rights_confirmed',image_permission_ref:'fixture-only-permission'};
  const data = await loadData(database({beans:[{...coffee,images:[licensed]}]}),'en',null);
  assert.equal(data.coffees[0].imageUrl, gallery.url);
  assert.equal(data.coffees[0].imageKind, 'product_artwork');
});
test('suspended recipes are excluded and external cover images need permission evidence', () => {
  const row = {id:'rights-recipe',title:'Test',brew_method:'v60',visibility:'public',cover_image_url:'https://example.test/cover.jpg'};
  assert.equal(mapRecipe({...row,rights_suspended:true},'en'),null);
  assert.equal(mapRecipe(row,'en').coverUrl,null);
  assert.equal(mapRecipe({...row,cover_image_usage_status:'rights_confirmed'},'en').coverUrl,null);
  assert.equal(mapRecipe({...row,cover_image_usage_status:'rights_confirmed',cover_image_permission_ref:'fixture-only-permission'},'en').coverUrl,row.cover_image_url);
  assert.equal(mapRecipe({...row,cover_image_url:'storage://recipe-images/owner/cover.jpg'},'en').coverUrl,'storage://recipe-images/owner/cover.jpg');
});
test('member bag photos survive mapping and gallery failures retain other candidates', async () => {
  const upload = 'storage://member-media/owner/bean.jpg';
  const row = { ...base, image_url: upload, image_usage_status: 'rights_confirmed', images: [
    { url: 'https://example.test/backup.jpg', position: 1, image_usage_status: 'rights_confirmed', image_permission_ref: 'fixture-permission' },
  ] };
  const data = await loadData(database({ beans: [row] }), 'en', null);
  assert.deepEqual(data.coffees[0].images, [upload, 'https://example.test/backup.jpg']);
  const held = await loadData(database({ beans: [{ ...row, image_usage_status: 'removal_requested' }] }), 'en', null);
  assert.equal(held.coffees[0].images.includes(upload), false);
});
test('recipe fallback images belong to its linked coffee and retain their own media permissions', () => {
  const row = { id: 'recipe', title: 'Recipe', brew_method: 'xbloom', visibility: 'public', bean_id: 'bean', roasted_product_id: 'product',
    coffee_bean: { id: 'bean', image_url: 'storage://member-media/owner/bean.jpg' },
    coffee_product: { id: 'product', image_url: 'https://example.test/product.jpg', image_usage_status: 'rights_confirmed', image_permission_ref: 'fixture-permission' } };
  assert.deepEqual(mapRecipe(row, 'en').coffeeImages, ['https://example.test/product.jpg', 'storage://member-media/owner/bean.jpg']);
  assert.equal(mapRecipe(row, 'en').coverUrl, null);
  assert.deepEqual(mapRecipe({ ...row, bean_id: 'other', coffee_product: { ...row.coffee_product, image_permission_ref: null } }, 'en').coffeeImages, []);
  assert.deepEqual(mapRecipe({ ...row, coffee_bean: null, coffee_product: null }, 'en').coffeeImages, []);
});
test('espresso yield and source ranges stay separate from input water and retain calculation disclosure', () => {
  const espresso = mapRecipe(
    {
      id: 'espresso',
      title: 'Espresso',
      brew_method: 'espresso',
      visibility: 'public',
      dose_grams: 18,
      water_grams: null,
      source_brew_parameters: {
        manual: {
          yield_grams: 36,
          yield_derived_from_ratio: true,
          time_min_seconds: 25,
          time_max_seconds: 30,
        },
      },
    },
    'en',
  );
  assert.equal(espresso.water, null);
  assert.equal(waterLabel(espresso), '36 g (calculated)');
  const filter = mapRecipe(
    {
      id: 'filter',
      title: 'Filter',
      brew_method: 'pour_over',
      visibility: 'public',
      dose_grams: 15,
      water_grams: null,
      water_temp_c_min: 90,
      water_temp_c_max: 94,
      source_brew_parameters: {
        manual: { water_min_ml: 240, water_max_ml: 260 },
      },
    },
    'en',
  );
  assert.equal(filter.water, null);
  assert.equal(waterLabel(filter), '240–260 ml');
  assert.equal(temperatureLabel(filter), '90–94°C');
});
test('exact public links make additional brew methods discoverable without attaching unrelated or private recipes', async () => {
  const data = await loadData(
    database({
      beans: [{ ...base, suitable_for_v60: false }],
      recipes: [
        {
          id: 'april',
          title: 'April',
          brew_method: 'april',
          visibility: 'public',
          bean_id: 'bean',
        },
        {
          id: 'orea',
          title: 'Other coffee',
          brew_method: 'orea',
          visibility: 'public',
          bean_id: 'different',
        },
        {
          id: 'private',
          title: 'Private',
          brew_method: 'switch',
          visibility: 'private',
          bean_id: 'bean',
        },
      ],
    }),
    'en',
    null,
    'april',
  );
  assert.deepEqual(data.coffees[0].methods, ['april']);
});
test('recipe cover kind is used only for the exact provenance image, preserving existing covers', () => {
  const row = {
    id: 'r',
    title: 'Recipe',
    brew_method: 'v60',
    visibility: 'public',
    cover_image_url: 'https://example.test/coffee.png',
    cover_image_usage_status: 'rights_confirmed',
    cover_image_permission_ref: 'fixture-only-permission',
    source_brew_parameters: {
      global_roasters_import: {
        photo_url: 'https://example.test/coffee.png',
        photo_kind: 'product_artwork',
      },
    },
  };
  assert.equal(mapRecipe(row, 'en').coverKind, 'product_artwork');
  assert.equal(
    mapRecipe(
      { ...row, cover_image_url: 'https://example.test/existing-cover.jpg' },
      'en',
    ).coverKind,
    undefined,
  );
});
test('xBloom source program supplies real dose, ml water, grind and per-pour temperatures without inventing a time', () => {
  const recipe = mapRecipe(
    {
      id: 'xb',
      title: 'Source program',
      brew_method: 'xbloom',
      visibility: 'public',
      source_brew_parameters: {
        dose: 15,
        water_ml: 225,
        grind_size: 60,
        pours: [
          { volume: 50, temperature: 88 },
          { volume: 70, temperature: 87 },
          { volume: 75, temperature: 87 },
          { volume: 30, temperature: 85 },
        ],
      },
    },
    'en',
  );
  assert.equal(recipe.dose, 15);
  assert.equal(recipe.waterUnit, 'ml');
  assert.equal(recipe.grindSetting, '60');
  assert.equal(temperatureLabel(recipe), '85–88°C across pours');
  assert.equal(recipe.seconds, null);
  const facts = recipeQuickFacts(recipe);
  assert.equal(facts.find((f) => f.key === 'water').value, '225 ml');
  assert.equal(
    facts.find((f) => f.key === 'time'),
    undefined,
  );
  assert.equal(
    facts.some((f) => f.value === '—'),
    false,
  );
  assert.equal(temperatureLabel({ ...recipe, temperature: 92 }), '92°C');
});
test('source descriptions remain qualitative and require a safe provenance link', () => {
  const profile = readSensory({
    source_url: 'https://example.test/archive',
    body_description: 'Full-bodied',
    body_description_ar: 'ممتلئ',
  });
  assert.deepEqual(profile.descriptions.body, {
    en: 'Full-bodied',
    ar: 'ممتلئ',
  });
  assert.equal(profile.body, undefined);
  assert.equal(
    readSensory({ body_description: 'Full-bodied' }).descriptions,
    undefined,
  );
});
test('a complete personality requires sourced notes, acidity, sweetness and body, including valid zero scores', () => {
  const partial = readSensory({
    source_url: 'https://example.test/coffee',
    scale_max: 5,
    acidity: 0,
    sweetness: 4,
  });
  assert.deepEqual(missingPersonalityAttributes(partial), ['body']);
  assert.equal(hasCompletePersonality(['Cocoa'], partial), false);
  const complete = readSensory({
    source_url: 'https://example.test/coffee',
    scale_max: 5,
    acidity: 0,
    sweetness: 4,
    body_description: 'Silky',
    body_description_ar: 'حريري',
  });
  assert.equal(hasCompletePersonality(['Cocoa'], complete), true);
  assert.equal(hasCompletePersonality([], complete), false);
  assert.equal(hasCompletePersonality(['  '], complete), false);
  assert.equal(
    hasCompletePersonality(['Cocoa'], {
      ...complete,
      sourceUrl: 'javascript:alert(1)',
    }),
    false,
  );
  const unsupported = readSensory({
    source_url: 'https://example.test/coffee',
    acidity: 3,
    sweetness: 4,
    body: 3,
  });
  assert.equal(hasCompletePersonality(['Cocoa'], unsupported), false);
});
test('general starters cannot relabel another coffee, a shared-coffee guide or an xBloom device profile', () => {
  const row = {
    id: 'general',
    title: 'General guide',
    brew_method: 'v60',
    visibility: 'public',
    bean_id: null,
    roasted_product_id: null,
    recipe_type: 'official_manufacturer',
    dose_grams: 15,
    water_grams: 250,
    steps: [
      { step_number: 1, title: 'Pour', description: 'Follow the source' },
    ],
    sources: [
      {
        source_url: 'https://example.test/guide',
        source_name: 'Publisher',
        data_confidence: 'official',
      },
    ],
  };
  assert.equal(isGeneralBrewGuide(mapRecipe(row, 'en')), true);
  for (const extra of [
    { bean_id: 'another-coffee' },
    { roasted_product_id: 'another-product' },
    { source_coffee_name: 'Specific coffee' },
    {
      source_brew_parameters: {
        manual: { applies_to_coffee_names: ['Specific coffee'] },
      },
    },
    {
      source_brew_parameters: {
        discovery: { applicable_coffee_names: ['Specific coffee'] },
      },
    },
    { brew_method: 'xbloom' },
    { visibility: 'private' },
    { sources: [] },
  ])
    assert.equal(
      isGeneralBrewGuide(mapRecipe({ ...row, ...extra }, 'en')),
      false,
    );
});

test('public cache survives offline reads without storing an account profile or saved IDs', async () => {
  const bundle = await loadData(database({ beans: [base] }), 'en', null);
  bundle.profile.flavors = ['chocolate'];
  bundle.savedBeanIds = ['private-saved-id'];
  const encoded = encodeCatalog(bundle, 'project-a', 'en', 1000);
  assert.ok(encoded);
  assert.equal(encoded.includes('private-saved-id'), false);
  assert.equal(Object.hasOwn(JSON.parse(encoded).data, 'profile'), false);
  const restored = decodeCatalog(encoded, 'project-a', 'en', 1001);
  assert.equal(restored.data.coffees[0].name, 'Real coffee');
  assert.deepEqual(restored.data.savedBeanIds, []);
  assert.deepEqual(restored.data.profile.flavors, []);
});
test('public cache rejects a different project, language, future timestamp, expired or malformed content', async () => {
  const bundle = await loadData(database({ beans: [base] }), 'en', null);
  const encoded = encodeCatalog(bundle, 'project-a', 'en', 1000);
  for (const [project, locale, now] of [['project-b', 'en', 1001], ['project-a', 'ar', 1001], ['project-a', 'en', 999], ['project-a', 'en', 1001 + CACHE_MAX_AGE]]) {
    assert.equal(decodeCatalog(encoded, project, locale, now), null);
  }
  for (const corrupt of ['{', JSON.stringify({ ...JSON.parse(encoded), data: { ...bundle, coffees: [null] } }), JSON.stringify({ ...JSON.parse(encoded), data: { ...bundle, recipes: [{ public: false }] } })]) {
    assert.equal(decodeCatalog(corrupt, 'project-a', 'en', 1001), null);
  }
});
test('pre-review public caches are ignored without mutating their saved data', async () => {
  const bundle = await loadData(database({ beans: [base] }), 'ar', null);
  const previous = JSON.stringify({...JSON.parse(encodeCatalog(bundle,'project-a','ar',1000)),version:2});
  assert.equal(decodeCatalog(previous,'project-a','ar',1001),null);
  assert.equal(JSON.parse(previous).data.coffees[0].id,base.id);
});
test('an oversized public catalog saves complete records within budget and discloses its offline subset', async () => {
  const bundle = await loadData(database({ beans: [base] }), 'ar', null);
  const recipe = mapRecipe({
    id: 'large-recipe', title: 'Published brewing guide', title_ar: 'وصفة تحضير موثقة',
    brew_method: 'v60', visibility: 'public', flavor_notes: [],
    dose_grams: 18, water_grams: 288, water_temp_c: 94,
    notes: 'Published detailed instructions. '.repeat(400), notes_ar: 'تعليمات التحضير المنشورة. '.repeat(400),
    steps: [{ step_number: 1, title: 'Pour', title_ar: 'الصب', description: 'Pour 288 g.', description_ar: 'صب 288 غ.' }],
    pours: [{ pour_number: 1, water_grams: 288, start_at_seconds: 0, is_bloom: false }],
    equipment: [], sources: [{ source_url: 'https://publisher.example/recipe', source_name: 'Publisher', data_confidence: 'official' }],
  }, 'ar');
  bundle.recipes = Array.from({ length: 40 }, (_, i) => ({ ...recipe, id: `recipe-${i}` }));
  bundle.recipeTotal = 3500;
  bundle.limited = false;
  bundle.savedBeanIds = ['private-saved-id'];
  const original = JSON.stringify(bundle);
  const originalJson = JSON.parse(original);
  const encoded = encodeCatalog(bundle, 'project-a', 'ar', 1000);
  assert.ok(encoded);
  assert.equal(storageFits(encoded), true);
  assert.equal(encoded.includes('private-saved-id'), false);
  const restored = decodeCatalog(encoded, 'project-a', 'ar', 1001).data;
  assert.equal(restored.limited, true);
  assert.equal(restored.recipeTotal, 3500);
  assert.deepEqual(restored.coffees, originalJson.coffees);
  assert.ok(restored.recipes.length > 0 && restored.recipes.length < bundle.recipes.length);
  for (const cached of restored.recipes) {
    assert.deepEqual(cached, originalJson.recipes.find(row => row.id === cached.id));
    assert.equal(cached.localeContent.ar.title, recipe.title);
    assert.equal(cached.localeContent.en.title, 'Published brewing guide');
    assert.equal(cached.sources[0].url, 'https://publisher.example/recipe');
    assert.equal(cached.pours[0].grams, 288);
  }
  assert.equal(JSON.stringify(bundle), original);
});
test('failed public sections retain last-good data; successful empty reads remove old rows', async () => {
  const old = await loadData(database({ beans: [base] }), 'en', null);
  const empty = await loadData(database({}), 'en', null);
  const partial = { ...empty, failures: { beans: true, products: false, recipes: false, profiles: false, personal: false }, warnings: true };
  assert.equal(mergeCatalog(partial, old).coffees[0].id, base.id);
  assert.equal(encodeCatalog(partial, 'project', 'en', Date.now()), null);
  assert.deepEqual(mergeCatalog(empty, old).coffees, []);
  assert.deepEqual(mergeCatalog(empty, old).recipes, []);
});

test('retained partial-cache sections remain labelled partial until complete live reads replace them', async () => {
  const old = await loadData(database({ beans: [base] }), 'en', null);
  old.limited = true;
  const cache = decodeCatalog(encodeCatalog(old, 'project-a', 'en', 1000), 'project-a', 'en', 1001).data;
  const empty = await loadData(database({}), 'en', null);
  for (const section of ['beans', 'products', 'recipes']) {
    const failed = { ...empty, warnings: true, failures: { ...empty.failures, [section]: true } };
    assert.equal(failed.limited, false);
    assert.equal(mergeCatalog(failed, cache).limited, true);
  }
  const replaced = mergeCatalog(empty, cache);
  assert.equal(replaced.limited, false);
  assert.deepEqual(replaced.coffees, []);
  assert.deepEqual(replaced.recipes, []);
  for (const section of ['profiles', 'personal'])
    assert.equal(mergeCatalog({ ...empty, failures: { ...empty.failures, [section]: true } }, cache).limited, false);
  assert.equal(mergeCatalog({ ...empty, limited: true }, old).limited, true);
});

test('optional device-profile failures keep fresh catalog rows without replacing the last complete disk snapshot', async () => {
  const fresh = await loadData(database({ beans: [base] }), 'en', null);
  const optionalFailure = { ...fresh, warnings: true, failures: { ...fresh.failures, profiles: true } };
  assert.equal(catalogReadFailed(optionalFailure), false);
  assert.equal(optionalFailure.warnings, true);
  assert.equal(mergeCatalog(optionalFailure, null).coffees[0].id, base.id);
  assert.equal(encodeCatalog(optionalFailure, 'project', 'en', Date.now()), null);
  for (const section of ['beans', 'products', 'recipes'])
    assert.equal(catalogReadFailed({ ...fresh, failures: { ...fresh.failures, [section]: true } }), true);
  assert.equal(catalogReadFailed({ ...fresh, failures: { ...fresh.failures, personal: true } }), false);
});

function idleApi(context, request, cancel) {
  for (const [key, value] of [['requestIdleCallback', request], ['cancelIdleCallback', cancel]]) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    context.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    });
  }
}

test('catalog persistence works without idle APIs and cancellation prevents an obsolete save', async context => {
  idleApi(context, undefined, undefined);
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let writes = 0;
  scheduleCatalogSave(() => { writes += 1; });
  const cancel = scheduleCatalogSave(() => { writes += 10; });
  cancel();
  assert.equal(writes, 0);
  context.mock.timers.tick(0);
  await Promise.resolve();
  assert.equal(writes, 1);
});

test('idle catalog persistence has a deadline and isolates thrown and rejected storage errors', async context => {
  const tasks = [];
  const cancelled = [];
  idleApi(context, (run, options) => {
    assert.equal(options.timeout, 1000);
    tasks.push(run);
    return tasks.length;
  }, id => cancelled.push(id));
  let writes = 0;
  const cancel = scheduleCatalogSave(() => { writes += 1; });
  cancel();
  tasks[0]();
  scheduleCatalogSave(() => { writes += 1; throw new Error('Storage full'); });
  scheduleCatalogSave(() => { writes += 1; return Promise.reject(new Error('Storage unavailable')); });
  tasks[1]();
  tasks[2]();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(cancelled, [1]);
  assert.equal(writes, 2);
});

test('device storage budgets count Arabic and emoji UTF-8 bytes, not only character count', () => {
  assert.equal(storageFits('a'.repeat(760_000)), true);
  assert.equal(storageFits('ع'.repeat(760_000)), false);
  assert.equal(storageFits('☕'.repeat(510_000)), false);
  assert.equal(storageFits('😀'.repeat(380_000)), false);
});

function controlledDatabase(rows, gates = new Map(), counts = new Map()) {
  return {
    from(name) {
      const filters = {};
      const query = {
        select() { return query; }, in() { return query; }, is() { return query; },
        or() { return query; }, order() { return query; }, limit() { return query; },
        eq(key, value) { filters[key] = value; return query; },
        then(done, reject) {
          counts.set(name, (counts.get(name) ?? 0) + 1);
          return Promise.resolve(gates.get(name)).then(() => ({
            data: typeof rows[name] === 'function' ? rows[name](filters) : rows[name] ?? [],
            error: null,
          })).then(done, reject);
        },
      };
      return query;
    },
  };
}
test('coffee previews render before recipes/account reads; locale changes share public work and isolate owners', async () => {
  let releaseRecipes, releasePersonal;
  const recipeGate = new Promise(resolve => { releaseRecipes = resolve; });
  const personalGate = new Promise(resolve => { releasePersonal = resolve; });
  const counts = new Map();
  const db = controlledDatabase({
    beans: [{ ...base, name_ar: 'بن سريع', name_en: 'Quick coffee' }],
    user_preferences: filters => [{ preferred_flavors: [filters.user_id], preferred_brew_methods: [] }],
    bean_saves: filters => [{ bean_id: filters.user_id + '-saved' }],
  }, new Map([['recipes', recipeGate], ['user_preferences', personalGate]]), counts);
  const stages = [];
  let coffeeReady, publicReady;
  const firstCoffee = new Promise(resolve => { coffeeReady = resolve; });
  const firstPublic = new Promise(resolve => { publicReady = resolve; });
  const en = loadData(db, 'en', 'owner-a', undefined, {
    onPublicReady: (bundle, complete) => {
      stages.push({ bundle, complete });
      if (complete) publicReady(); else coffeeReady();
    },
  });
  const ar = loadData(db, 'ar', 'owner-b');
  try {
    await firstCoffee;
    assert.equal(stages[0].bundle.coffees[0].name, 'Quick coffee');
    assert.deepEqual(stages[0].bundle.profile.flavors, []);
    assert.deepEqual(stages[0].bundle.savedBeanIds, []);
    assert.equal(counts.get('beans'), 1);
    assert.equal(counts.get('recipes'), 2); // Global + coffee-linked reads, shared by both locales.
    releaseRecipes();
    await firstPublic;
    assert.deepEqual(stages.at(-1).bundle.profile.flavors, []);
    releasePersonal();
    const [english, arabic] = await Promise.all([en, ar]);
    assert.equal(arabic.coffees[0].name, 'بن سريع');
    assert.deepEqual(english.profile.flavors, ['owner-a']);
    assert.deepEqual(arabic.profile.flavors, ['owner-b']);
    assert.deepEqual(english.savedBeanIds, ['owner-a-saved']);
    assert.deepEqual(arabic.savedBeanIds, ['owner-b-saved']);
    const guest = await loadData(db, 'en', null);
    assert.deepEqual(guest.profile.flavors, []);
    assert.deepEqual(guest.savedBeanIds, []);
    assert.equal(counts.get('beans'), 1);
    await loadData(db, 'en', null, undefined, { publicRevision: 1 });
    assert.equal(counts.get('beans'), 2); // Explicit refresh bypasses a fresh shared result.
  } finally { releaseRecipes(); releasePersonal(); }
});
test('public memory snapshots expire and failed reads retry without caching account data', async context => {
  let clock = 1_000_000;
  context.mock.method(Date, 'now', () => clock);
  const counts = new Map();
  let beanRows = [{ ...base }];
  const db = controlledDatabase({ beans: () => beanRows }, new Map(), counts);
  await loadData(db, 'en', null);
  clock += 300_001;
  await loadData(db, 'ar', null);
  assert.equal(counts.get('beans'), 2);
  beanRows = null;
  const failed = await loadData(db, 'en', null, undefined, { publicRevision: 2 });
  assert.equal(failed.failures.beans, true);
  beanRows = [{ ...base }];
  const restored = await loadData(db, 'en', null, undefined, { publicRevision: 2 });
  assert.equal(restored.failures.beans, false);
  assert.equal(restored.coffees.length, 1);
  assert.equal(counts.get('beans'), 4);
});

test('public reads use an independent client while member data stays owner scoped', async () => {
  const publicCounts = new Map(), memberCounts = new Map();
  const publicDb = controlledDatabase({ beans: [{ ...base }] }, new Map(), publicCounts);
  const memberDb = controlledDatabase({ bean_saves: filters => [{ bean_id: filters.user_id + '-saved' }] }, new Map(), memberCounts);
  const result = await loadData(memberDb, 'en', 'owner-a', undefined, { publicDb });
  assert.equal(result.coffees.length, 1);
  assert.deepEqual(result.savedBeanIds, ['owner-a-saved']);
  assert.equal(memberCounts.has('beans'), false);
  assert.equal(publicCounts.has('bean_saves'), false);
});

test('a never-settling read finishes as a recoverable failure within the deadline', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = new Promise(() => {});
  const db = controlledDatabase({}, new Map([['beans', gate]]), new Map());
  const loading = loadData(db, 'en', null);
  context.mock.timers.tick(12000);
  const result = await loading;
  assert.equal(result.failures.beans, true);
  assert.equal(result.warnings, true);
  assert.deepEqual(result.coffees, []);
});

const { reviewedEquipmentGallery, validateReview } = await import(pathToFileURL(temp + '/catalog.mjs').href);
test('equipment opinions accept three trimmed Unicode characters and preserve rating and length limits', () => {
  for (const text of ['زين', '  حلو  ', '👍👍👍', 'ز'.repeat(2000)]) assert.equal(validateReview(4, text, '', ''), true);
  for (const text of ['', '  ', 'ز', 'زي', '👍👍', 'ز'.repeat(2001)]) assert.equal(validateReview(4, text, '', ''), false);
  for (const rating of [0, 6, 3.5]) assert.equal(validateReview(rating, 'زين', '', ''), false);
  assert.equal(validateReview(4, 'زين', 'ز'.repeat(501), ''), false);
  assert.equal(validateReview(4, 'زين', '', 'ز'.repeat(501)), false);
});
test('equipment gallery only exposes reviewed sourced photos, deduplicates and localizes alt text', () => {
  const photo = {url:'https://manufacturer.example/front.jpg', source_url:'https://manufacturer.example/model', usage_status:'rights_confirmed', permission_ref:'fixture-only-permission', alt_ar:'أمام', alt_en:'Front'};
  const spec = {catalog:{schema_version:1,images:[photo,photo,{...photo,url:'https://manufacturer.example/no-license.jpg',permission_ref:''},{...photo,url:'https://manufacturer.example/source-linked.jpg',usage_status:'source_linked'},{...photo,url:'javascript:alert(1)'},{...photo,url:'https://manufacturer.example/private.jpg',usage_status:'unreviewed'},{...photo,url:'https://manufacturer.example/no-source.jpg',source_url:''},{...photo,url:'https://manufacturer.example/side.jpg',usage_status:'rights_confirmed'}]}};
  assert.deepEqual(reviewedEquipmentGallery(spec,'ar').map(p=>p.alt),['أمام','أمام']);
  assert.deepEqual(reviewedEquipmentGallery(spec,'en').map(p=>p.url),['https://manufacturer.example/front.jpg','https://manufacturer.example/side.jpg']);
  assert.deepEqual(reviewedEquipmentGallery({catalog:{schema_version:2,images:[photo]}},'en'),[]);
  assert.deepEqual(reviewedEquipmentGallery({catalog:{schema_version:1,images:'bad'}},'en'),[]);
});


test('old saved recipes remain valid while malformed coffee image candidates are rejected', () => {
  const recipe = mapRecipe({ id: 'cached-photo', title: 'Saved recipe', brew_method: 'xbloom', visibility: 'public' }, 'en');
  assert.equal(validRecipe({ ...recipe, coffeeImages: undefined }), true);
  assert.equal(validRecipe({ ...recipe, coffeeImages: ['storage://member-media/owner/photo.jpg'] }), true);
  for (const coffeeImages of [{ url: 'https://example.test/photo.jpg' }, 'bad-array', [null], [123]])
    assert.equal(validRecipe({ ...recipe, coffeeImages }), false);
});
