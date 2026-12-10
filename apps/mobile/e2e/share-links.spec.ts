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

test.describe('on a phone browser', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  test('a shared recipe page offers to open the same recipe in the app', async ({ page }) => {
    await page.addInitScript(() => { window.open = ((url: string) => { document.body.dataset.opened = String(url); return null; }) as typeof window.open; });
    await page.route('https://mobilefixture.supabase.co/**', route => {
      const url = new URL(route.request().url());
      const single = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
      const body = url.pathname.endsWith('/recipes') ? (single ? recipe : [recipe]) : [];
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto('/recipe/' + recipe.id);
    const bar = page.getByTestId('open-in-app');
    await expect(bar).toContainText('افتح هذه الصفحة في تطبيق BeanMora');
    await bar.getByRole('button', { name: 'افتح', exact: true }).click();
    await expect.poll(() => page.locator('body').getAttribute('data-opened')).toBe('beanmora://recipe/' + recipe.id);
    await bar.getByRole('button', { name: 'إخفاء', exact: true }).click();
    await expect(bar).toHaveCount(0);
  });
  test('the home page shows no open-in-app bar', async ({ page }) => {
    await page.route('https://mobilefixture.supabase.co/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await page.goto('/');
    await expect(page.getByTestId('library-navigation')).toBeVisible();
    await expect(page.getByTestId('open-in-app')).toHaveCount(0);
  });
});
