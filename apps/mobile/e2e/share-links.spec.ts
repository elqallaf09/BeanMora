import { expect, test } from '@playwright/test';

// Isolated fixture, never written to the production catalog.
const recipe = {
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', slug: 'share-link-fixture',
  title: 'Shared link recipe', title_ar: 'وصفة الرابط المشترك',
  visibility: 'public', brew_method: 'v60', recipe_type: 'official_roaster', source_author_name: 'Fixture',
  serving_style: 'hot', dose_grams: 18, water_grams: 288, water_temp_c: 92, total_time_seconds: 180,
  flavor_notes: ['orange'], source_brew_parameters: { manual: { source_ratio_text: '1:16' }, discovery: { serving_style: 'hot' } },
  pours: [{ pour_number: 1, water_grams: 288, start_at_seconds: 0, is_bloom: false }], steps: [], sources: [], equipment: [],
};

test('a shared recipe link opens the same recipe and sharing it sends that link', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: async (payload: ShareData) => { document.body.dataset.shared = payload.text ?? ''; } });
  });
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = new URL(route.request().url());
    const single = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const body = url.pathname.endsWith('/recipes') ? (single ? recipe : [recipe]) : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/recipe/' + recipe.id);
  await expect(page.getByRole('heading', { name: recipe.title_ar, exact: true })).toBeVisible();
  await page.getByTestId('app-header').getByRole('button', { name: 'مشاركة', exact: true }).click();
  await expect.poll(() => page.locator('body').getAttribute('data-shared')).toContain('https://beanmora-mobile.expo.app/recipe/' + recipe.id);
});

test('a link to something that is not shared content leaves the app on home', async ({ page }) => {
  await page.route('https://mobilefixture.supabase.co/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/recipe/not-a-uuid');
  await expect(page.getByTestId('home-scroll')).toBeVisible();
});
