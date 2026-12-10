import { expect, test } from '@playwright/test';
import { openRecipeLibrary } from './navigation';

// Isolated fixtures, never written to the production catalog.
const recipes = Array.from({ length: 24 }, (_, i) => ({
  id: `abcdabcd-abcd-4bcd-8bcd-${String(i).padStart(12, '0')}`, slug: `return-fixture-${i}`,
  title: `Return fixture ${i}`, title_ar: `وصفة العودة ${i}`,
  visibility: 'public', brew_method: 'v60', recipe_type: 'official', source_author_name: 'Fixture',
  serving_style: 'hot', dose_grams: 15, water_grams: 250, water_temp_c: 93, total_time_seconds: 180,
  flavor_notes: ['توت العليق', 'فواكه', 'كرز', 'فراولة', 'تفاح أحمر', 'عنب'],
  source_brew_parameters: { manual: { source_ratio_text: '1:16' } }, pours: [], steps: [], sources: [], equipment: [],
}));

test('going back from a recipe returns to the same place in the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const p = new URL(route.request().url()).pathname;
    const list = p.endsWith('/recipes') || p.endsWith('/rpc/search_public_recipes');
    return route.fulfill({ status: 200, contentType: 'application/json',
      headers: { 'content-range': list ? `0-${recipes.length - 1}/${recipes.length}` : '*/0', 'access-control-expose-headers': 'content-range' },
      body: JSON.stringify(list ? recipes : []) });
  });
  await page.goto('/');
  await openRecipeLibrary(page, 'ar');
  const target = page.getByRole('button', { name: 'وصفة العودة 9', exact: true }).first();
  await target.scrollIntoViewIfNeeded();
  const before = await target.boundingBox();
  await target.click();
  await expect(page.getByTestId('recipe-detail')).toBeVisible();
  if (process.env.SHOT) await page.getByTestId('recipe-detail').screenshot({ path: '/tmp/flavors.png' });
  await page.getByRole('button', { name: 'رجوع', exact: true }).click();
  await expect(target).toBeVisible();
  const after = await target.boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(4);
});
