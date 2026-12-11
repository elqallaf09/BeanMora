import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { openRecipeLibrary, settleScreen } from './navigation';
import { setLanguage } from './settings';

// Isolated layout fixture, never written to the production catalog.
const recipe = {
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  slug: 'desktop-layout-fixture',
  title: 'Desktop recipe layout', title_ar: 'وصفة لاختبار عرض الكمبيوتر',
  visibility: 'public', brew_method: 'v60', recipe_type: 'official_roaster',
  source_author_name: 'Layout fixture',
  serving_style: 'hot', dose_grams: 20, water_grams: 300,
  water_temp_c: 90, total_time_seconds: 210,
  flavor_notes: ['orange', 'brown sugar', 'jasmine'],
  source_brew_parameters: {
    manual: {
      source_ratio_text: '1:15', equipment: 'Hario V60',
      best_roast_age_min_days: 7, best_roast_age_max_days: 20,
    },
    discovery: { serving_style: 'hot' },
  },
  pours: Array.from({ length: 5 }, (_, i) => ({
    pour_number: i + 1, water_grams: 60, start_at_seconds: i * 35, is_bloom: i === 0,
  })),
  steps: [], sources: [], equipment: [],
};

async function reply(route: Route, data: unknown[]) {
  await route.fulfill({
    status: 200, contentType: 'application/json',
    headers: {
      'content-range': data.length ? `0-${data.length - 1}/${data.length}` : '*/0',
      'access-control-expose-headers': 'content-range',
    },
    body: JSON.stringify(data),
  });
}

async function openRecipe(page: Page, locale: 'ar' | 'en', width: number, fixture: Record<string, unknown> = recipe) {
  await page.setViewportSize({ width, height: 900 });
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    return reply(route, path.endsWith('/rpc/search_public_recipes') || path.endsWith('/recipes') ? [fixture] : []);
  });
  await page.goto('/');
  if (locale !== 'ar') await setLanguage(page, locale);
  await openRecipeLibrary(page, locale);
  await page.getByTestId('recipe-catalog').getByRole('button', {
    name: locale === 'ar' ? recipe.title_ar : recipe.title, exact: true,
  }).click();
  await expect(page.getByTestId('recipe-detail')).toBeVisible();
  await settleScreen(page, 'recipe-detail');
}

async function box(locator: Locator) {
  const value = await locator.boundingBox();
  expect(value).not.toBeNull();
  return value!;
}

async function expectNoOverflow(page: Page) {
  const detail = page.getByTestId('recipe-detail');
  expect(await detail.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const locale of ['ar', 'en'] as const) {
  for (const width of [1024, 1440, 1920]) {
    test(`recipe uses desktop columns (${locale}, ${width}px)`, async ({ page }) => {
      await openRecipe(page, locale, width);
      const overview = await box(page.getByTestId('recipe-overview'));
      const prep = await box(page.getByTestId('recipe-preparation'));
      const layout = await box(page.getByTestId('recipe-detail-layout'));
      const photo = await box(page.getByTestId('recipe-visual'));
      const timer = await box(page.getByTestId('brew-elapsed'));
      expect(Math.abs(overview.y - prep.y)).toBeLessThan(2);
      expect(layout.width).toBeGreaterThan(900);
      expect(layout.width).toBeLessThanOrEqual(1440);
      expect(overview.width).toBeGreaterThan(400);
      expect(prep.width).toBeGreaterThan(400);
      if (locale === 'ar') expect(overview.x).toBeGreaterThan(prep.x);
      else expect(overview.x).toBeLessThan(prep.x);
      expect(photo.width).toBeLessThanOrEqual(144);
      expect(photo.height).toBeLessThanOrEqual(150);
      expect(timer.y + timer.height).toBeLessThan(350);
      await expect(page.getByTestId('recipe-source-facts')).toContainText('20 g');
      await expect(page.getByTestId('recipe-source-facts')).toContainText('300 g');
      await expect(page.getByTestId('recipe-supplemental-facts')).toContainText('Hario V60');
      await expect(page.getByTestId('guided-brew')).toHaveCount(1);
      await expectNoOverflow(page);
    });
  }
  for (const width of [320, 390, 900, 1023]) {
    test(`recipe remains stacked on narrow web (${locale}, ${width}px)`, async ({ page }) => {
      await openRecipe(page, locale, width);
      const overview = await box(page.getByTestId('recipe-overview'));
      const prep = await box(page.getByTestId('recipe-preparation'));
      expect(prep.y).toBeGreaterThanOrEqual(overview.y + overview.height);
      expect(Math.abs(overview.x - prep.x)).toBeLessThan(2);
      await expect(page.getByTestId('guided-brew')).toHaveCount(1);
      await expectNoOverflow(page);
    });
  }
}

for (const [locale, width] of [['ar', 320], ['ar', 430], ['en', 390]] as const) {
  test(`iced recipe pairs temperature and ice and shares the displayed settings (${locale}, ${width}px)`, async ({ page }) => {
    const source = 'https://example.com/soda-shop-swirl';
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: async (payload: ShareData) => {
        document.body.dataset.sharedSettings = payload.text;
      } });
    });
    await openRecipe(page, locale, width, {
      ...recipe, brew_method: 'xbloom', serving_style: 'iced', water_grams: null, total_time_seconds: null,
      grinder_setting: '37', source_brew_parameters: { water_ml: 160, model: 'Studio', manual: { ice_grams: 150 },
        pours: [{ volume: 60, temperature: 90, flow_rate: 3, pause_seconds: 0 }] },
      sources: [{ source_name: 'Fixture', source_url: source, data_confidence: 'official' }],
    });
    const facts = page.getByTestId('recipe-source-facts');
    const temp = await box(facts.getByTestId('recipe-fact-temp'));
    const ice = await box(facts.getByTestId('recipe-fact-ice'));
    const water = await box(facts.getByTestId('recipe-fact-drop'));
    expect(Math.abs(temp.y - ice.y)).toBeLessThan(1);
    expect(Math.abs(ice.width - water.width)).toBeLessThan(1);
    expect(Math.abs(temp.width - ice.width)).toBeLessThan(1);
    if (locale === 'ar') expect(temp.x).toBeGreaterThan(ice.x);
    else expect(temp.x).toBeLessThan(ice.x);
    await expect(page.getByTestId('recipe-fact-ice')).toHaveCount(1);
    await expectNoOverflow(page);
    await page.getByTestId('app-header').getByRole('button', { name: locale === 'ar' ? 'مشاركة' : 'Share', exact: true }).click();
    const text = await page.locator('body').getAttribute('data-shared-settings');
    for (const value of [locale === 'ar' ? recipe.title_ar : recipe.title, '20 g', '160 ml', '37', '90°C', '150 g', '60 ml', '3 ml/s']) {
      expect(text).toContain(value);
    }
    expect(text).not.toContain(source);
    expect(text).toContain(locale === 'ar' ? 'الثلج: 150 g' : 'Ice: 150 g');
    expect(text).not.toContain('—');
  });
}

test('the brew share button sends the same message and BeanMora link as the header', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: async (payload: ShareData) => {
      document.body.dataset.sharedSettings = payload.text;
    } });
  });
  await openRecipe(page, 'ar', 390, { ...recipe, sources: [{ source_name: 'Fixture', source_url: 'https://example.com/source-page', data_confidence: 'official' }] });
  await page.getByTestId('app-header').getByRole('button', { name: 'مشاركة', exact: true }).click();
  const header = await page.locator('body').getAttribute('data-shared-settings');
  expect(header).toContain('/recipe/');
  expect(header).not.toContain('example.com');
  await page.locator('body').evaluate(body => { delete body.dataset.sharedSettings; });
  await page.getByTestId('guided-brew').getByRole('button', { name: 'مشاركة الوصفة والإعدادات', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-shared-settings', header!);
});

test('resize preserves a running brew and saving still works', async ({ page }) => {
  await page.clock.install();
  await openRecipe(page, 'ar', 1440);
  const detail = page.getByTestId('recipe-detail');
  // Freeze input time so a busy worker cannot cross a timer tick while clicking.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await detail.getByRole('button', { name: 'ابدأ التحضير', exact: true }).click();
  await page.clock.runFor(5000);
  await expect(page.getByTestId('brew-elapsed')).toHaveText('0:05');
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(page.getByTestId('brew-elapsed')).toHaveText('0:05');
  await page.clock.runFor(3000);
  await expect(page.getByTestId('brew-elapsed')).toHaveText('0:08');
  await page.setViewportSize({ width: 1440, height: 900 });
  await detail.getByRole('button', { name: 'إيقاف مؤقت', exact: true }).click();
  await expect(page.getByTestId('brew-elapsed')).toHaveText('0:08');
  await detail.getByRole('button', { name: 'حفظ الوصفة على الجهاز', exact: true }).click();
  await expect(detail.getByRole('button', { name: 'إزالة الوصفة من المحفوظة', exact: true })).toBeVisible();
  await expectNoOverflow(page);
});

test('a recipe page counts the visit, the brew start and the share, and shows the totals', async ({ page }) => {
  const calls: Record<string, unknown>[] = [];
  await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: async () => undefined }); });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/rpc/record_content_activity')) { calls.push(route.request().postDataJSON()); return route.fulfill({ contentType: 'application/json', body: 'true' }); }
    if (path.endsWith('/rpc/content_stats')) return reply(route, [{ target: recipe.id, views: 1200, uses: 48, shares: 7 }]);
    return reply(route, path.endsWith('/rpc/search_public_recipes') || path.endsWith('/recipes') ? [recipe] : []);
  });
  await page.goto('/');
  await openRecipeLibrary(page, 'ar');
  await page.getByTestId('recipe-catalog').getByRole('button', { name: recipe.title_ar, exact: true }).click();
  await expect(page.getByTestId('content-stats').first()).toHaveAttribute('aria-label', '1,200 مشاهدة، 48 استخدمها، 7 مشاركة');
  await expect.poll(() => calls.map(c => c.p_action)).toContain('view');
  expect(calls[0]).toMatchObject({ p_kind: 'recipe', p_target: recipe.id, p_action: 'view' });
  await page.getByTestId('recipe-detail').getByRole('button', { name: 'ابدأ التحضير', exact: true }).click();
  await expect.poll(() => calls.map(c => c.p_action)).toContain('use');
  await page.getByTestId('app-header').getByRole('button', { name: 'مشاركة', exact: true }).click();
  await expect.poll(() => calls.map(c => c.p_action)).toContain('share');
});
