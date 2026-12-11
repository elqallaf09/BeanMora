import { test, expect } from '@playwright/test';
import { setLanguage } from './settings';

const models = Array.from({ length: 120 }, (_, i) => ({
  id: '44444444-4444-4444-8444-' + String(i).padStart(12, '0'),
  name: `${i % 2 ? 'Rocket' : 'Profitec'} Model ${String(i).padStart(3, '0')}`,
  category: i % 3 ? 'espresso_machine' : 'grinder',
  brand: { name: i % 2 ? 'Rocket' : 'Profitec' },
  requires_review: false,
  specifications: {
    catalog: {
      schema_version: 1,
      name_ar: `موديل تجربة ${String(i).padStart(3, '0')}`,
      facts: { operation: ['تشغيل يدوي', 'Manual operation'] },
    },
  },
}));

for (const width of [390, 1024])
  test(`equipment filters, comparison and cached return at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let reads = 0;
    await page.route('https://mobilefixture.supabase.co/**', (route) => {
      const equipment = new URL(route.request().url()).pathname.endsWith(
        '/equipment_models',
      );
      if (equipment) reads++;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(equipment ? models : []),
      });
    });
    await page.goto('/');
    await setLanguage(page, 'en');
    await page
      .getByRole('button', { name: 'Equipment', exact: true })
      .click();
    await expect(
      page.getByText('120 of 120 models', { exact: true }),
    ).toBeVisible();
    const initialReads = reads; // Home also loads recommendations in the initial locale.
    // A large catalog must not mount every card on entry.
    expect(
      await page.locator('[data-testid^="equipment-card-"]').count(),
    ).toBeLessThan(80);
    await page.getByRole('button', { name: 'Brand: All brands', exact: true }).click();
    await page
      .getByRole('button', { name: 'Rocket', exact: true })
      .click();
    await expect(
      page.getByText('60 of 120 models', { exact: true }),
    ).toBeVisible();
    await page.getByLabel('Find equipment', { exact: true }).fill('119');
    await expect(
      page.getByText('1 of 120 models', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: models[119].name, exact: true }),
    ).toBeVisible();
    // Return to the same filtered row, including its position in a virtualized list.
    const search = page.getByLabel('Find equipment', { exact: true });
    await search.fill('Rocket Model');
    const list = page.getByTestId('equipment-scroll');
    await page.getByRole('button', { name: /^Equipment type:/ }).click();
    await page.getByRole('button', { name: 'Espresso machines', exact: true }).click();
    const target = models[width === 390 ? 13 : 35];
    const modelButton = page.getByRole('button', { name: target.name, exact: true });
    await modelButton.scrollIntoViewIfNeeded();
    const offset = await list.evaluate(node => node.scrollTop);
    expect(offset).toBeGreaterThan(100);
    await modelButton.click();
    await expect(page.getByTestId('equipment-detail-summary')).toContainText(target.name);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(search).toHaveValue('Rocket Model');
    await expect(page.getByRole('button', { name: 'Brand: Rocket', exact: true })).toBeAttached();
    await expect(page.getByRole('button', { name: 'Equipment type: Espresso machines', exact: true })).toBeAttached();
    await expect.poll(() => list.evaluate(node => node.scrollTop)).toBeCloseTo(offset, -1);
    expect(reads).toBe(initialReads);
    await page
      .getByRole('button', {
        name: 'Clear equipment filters',
        exact: true,
      })
      .click();
    // A model the catalog lacks offers the closest ones instead of an empty page.
    await page
      .getByLabel('Find equipment', { exact: true })
      .fill('rocket model 999');
    await expect(page.getByTestId('equipment-nearest')).toContainText(
      '"rocket model 999" is not in the directory yet.',
    );
    await expect(
      page.getByText('60 of 120 models', { exact: true }),
    ).toBeVisible();
    // A guest sees how to ask for the missing model and that it needs an account.
    const request = page.getByTestId('equipment-request');
    await expect(
      request.getByRole('button', { name: 'Request "rocket model 999"', exact: true }),
    ).toBeVisible();
    await expect(request).toContainText('Sign in to send a request.');
    await page
      .getByLabel('Find equipment', { exact: true })
      .fill('00 model');
    await expect(request).toHaveCount(0);
    await expect(page.getByTestId('equipment-nearest')).toHaveCount(0);
    await page
      .getByLabel('Find equipment', { exact: true })
      .fill('Model 00');
    await expect(
      page.getByText('10 of 120 models', { exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Add to comparison', exact: true })
      .first()
      .click();
    await page
      .getByRole('button', { name: 'Add to comparison', exact: true })
      .first()
      .click();
    await page
      .getByRole('button', { name: 'Compare (2/3)', exact: true })
      .click();
    await expect(
      page.getByRole('heading', {
        name: 'Equipment comparison',
        exact: true,
      }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Close comparison', exact: true })
      .click();
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await page
      .getByRole('button', { name: 'Equipment', exact: true })
      .click();
    await expect(
      page.getByText('120 of 120 models', { exact: true }),
    ).toBeVisible();
    expect(reads).toBe(initialReads);
    await setLanguage(page, 'ar');
    await page
      .getByRole('button', { name: 'أدوات القهوة', exact: true })
      .click();
    await expect(
      page.getByText('120 من 120 موديلًا', { exact: true }),
    ).toBeVisible();
    await page
      .getByLabel('ابحث عن أداة', { exact: true })
      .fill('تجربة 119');
    await expect(
      page.getByRole('button', { name: 'موديل تجربة 119', exact: true }),
    ).toBeVisible();
    const card = await page
      .getByTestId('equipment-card-' + models[119].id)
      .boundingBox();
    // Includes the additional 44px Add to my equipment action on each card.
    expect(card!.height).toBeLessThan(300);
    await expect(page.getByTestId('equipment-card-' + models[119].id).getByRole('button', { name: 'إضافة إلى معداتي', exact: true })).toBeVisible();
    expect(card!.x).toBeGreaterThanOrEqual(0);
    expect(card!.x + card!.width).toBeLessThanOrEqual(width);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`equipment-${width}.png`),
    });
    expect(errors).toEqual([]);
  });

test('grinders show model facts and care without brewer recipes or preparation guides', async ({ page }) => {
  const genericAr = 'أداة لتحضير القهوة. راجع تعليمات المصنع للتشغيل والسعة والتوافق.';
  const genericEn = 'Coffee equipment. Check the manufacturer instructions for operation, capacity and compatibility.';
  const grinder = {
    ...models[0], name: '1Zpresso J-Max', category: 'grinder', suitable_brew_methods: ['espresso', 'v60'],
    specifications: { catalog: { schema_version: 1, name_ar: 'ون زبريسو J-Max',
      description_ar: genericAr, description_en: genericEn, facts: { operation: ['يدوي', 'Manual'] } } },
  };
  const brewer = { ...models[1], suitable_brew_methods: ['espresso'] };
  const recipeReads: string[] = [];
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/recipes') && url.searchParams.get('brew_method')?.startsWith('in.'))
      recipeReads.push(url.searchParams.get('brew_method')!);
    return route.fulfill({ json: url.pathname.endsWith('/equipment_models') ? [grinder, brewer] : [] });
  });
  await page.goto('/');
  await setLanguage(page, 'en');
  await page.getByRole('button', { name: 'Equipment', exact: true }).click();
  const before = recipeReads.length;
  await page.getByRole('button', { name: grinder.name, exact: true }).click();
  const detail = page.getByTestId('equipment-detail-scroll');
  await expect(detail.getByText('Manual', { exact: true })).toBeVisible();
  await expect(detail.getByText(genericEn, { exact: true })).toHaveCount(0);
  await expect(detail.getByTestId('equipment-brew-guides')).toHaveCount(0);
  await expect(detail.getByText('Recipes for this brew method', { exact: true })).toHaveCount(0);
  expect(recipeReads).toHaveLength(before);
  await setLanguage(page, 'ar');
  await expect(detail.getByText('يدوي', { exact: true })).toBeVisible();
  await expect(detail.getByText(genericAr, { exact: true })).toHaveCount(0);
  await expect(detail.getByText('الاستخدام والعناية', { exact: true })).toBeVisible();
  await expect(detail.getByText('وصفات مناسبة لطريقة الأداة', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'رجوع', exact: true }).click();
  await page.getByRole('button', { name: brewer.specifications.catalog.name_ar, exact: true }).click();
  await expect(detail.getByTestId('equipment-brew-guides')).toContainText('إسبريسو');
  await expect(detail.getByText('وصفات مناسبة لطريقة الأداة', { exact: true })).toBeVisible();
  await expect.poll(() => recipeReads).toContain('in.(espresso)');
});

test('scales show no brew guides, method recipes or editorial note', async ({ page }) => {
  const scale = { ...models[0], name: 'Acaia Lunar 2021', category: 'scale', suitable_brew_methods: ['espresso', 'v60'] };
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = new URL(route.request().url());
    return route.fulfill({ json: url.pathname.endsWith('/equipment_models') ? [scale] : [] });
  });
  await page.goto('/');
  await setLanguage(page, 'en');
  await page.getByRole('button', { name: 'Equipment', exact: true }).click();
  await page.getByRole('button', { name: scale.name, exact: true }).click();
  await setLanguage(page, 'ar');
  const detail = page.getByTestId('equipment-detail-scroll');
  await expect(detail.getByText('الاستخدام والعناية', { exact: true })).toBeVisible();
  await expect(detail.getByTestId('equipment-brew-guides')).toHaveCount(0);
  await expect(detail.getByText('وصفات مناسبة لطريقة الأداة', { exact: true })).toHaveCount(0);
  await expect(detail.getByText(/دليل BeanMora/)).toHaveCount(0);
});
