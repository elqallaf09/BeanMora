import { expect, test, type Route } from '@playwright/test';

const recipe = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', title: 'Strawberry recipe', title_ar: 'وصفة الفراولة',
  visibility: 'public', brew_method: 'v60', recipe_type: 'official_roaster', bean_id: null, roasted_product_id: null,
  dose_grams: 15, water_grams: 250, flavor_notes: ['strawberry'], steps: [], sources: [], equipment: [], pours: [],
};
const other = { ...recipe, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', title: 'Chocolate recipe', title_ar: 'وصفة الشوكولاتة', flavor_notes: ['chocolate'] };
const reply = (route: Route, data: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });

test('results appear under the home search box while typing, with no search button', async ({ page }) => {
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    return reply(route, path.endsWith('/recipes') ? [recipe, other] : []);
  });
  await page.goto('/');
  await page.getByTestId('home-search-input').fill('فراولة');
  const results = page.getByTestId('home-live-results');
  await expect(results.getByRole('button', { name: 'وصفة الفراولة', exact: true })).toBeVisible();
  await expect(results.getByRole('button', { name: 'وصفة الشوكولاتة', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('home-live-all')).toContainText('فراولة');
  await results.getByRole('button', { name: 'وصفة الفراولة', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'وصفة الفراولة' }).filter({ visible: true }).first()).toBeVisible();
});
