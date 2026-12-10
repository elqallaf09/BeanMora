import { expect, test } from '@playwright/test';

// Isolated fixture, never written to the production catalog.
const recipe = {
  id: 'fafafafa-fafa-4afa-8afa-fafafafafafa', slug: 'planner-memory-fixture',
  title: 'Planner memory recipe', title_ar: 'وصفة تذكر الصانع',
  visibility: 'public', brew_method: 'xbloom', recipe_type: 'official', source_author_name: 'Fixture',
  serving_style: 'hot', dose_grams: 15, water_grams: 240, water_temp_c: 94, total_time_seconds: 180, grinder_setting: '40',
  flavor_notes: [], source_brew_parameters: { model: 'Studio', pours: [{ volume: 240, temperature: 94, flow_rate: 3, pause_seconds: 0 }] },
  pours: [], steps: [], sources: [], equipment: [],
};

test('the xBloom maker stays closed after visiting a recipe; the header shortcut opens it again', async ({ page }) => {
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = new URL(route.request().url());
    const recipes = url.pathname.endsWith('/recipes') || url.pathname.endsWith('/rpc/search_public_recipes');
    return route.fulfill({ status: 200, contentType: 'application/json',
      headers: { 'content-range': recipes ? '0-0/1' : '*/0', 'access-control-expose-headers': 'content-range' },
      body: JSON.stringify(recipes ? [recipe] : []) });
  });
  await page.goto('/');
  const shortcut = page.getByTestId('app-header').getByRole('button', { name: 'صانع وصفات xBloom', exact: true });
  await shortcut.click();
  const maker = page.getByTestId('xbloom-planner').getByRole('button', { name: 'اصنع وصفة xBloom لبنّك', exact: true });
  await expect(maker).toContainText('−');
  await maker.click();
  await expect(maker).toContainText('+');
  await page.getByRole('button', { name: recipe.title_ar, exact: true }).first().click();
  await expect(page.getByTestId('recipe-detail')).toBeVisible();
  await page.getByRole('button', { name: 'رجوع', exact: true }).click();
  await expect(maker).toContainText('+');
  await page.getByTestId('bottom-navigation').getByRole('button', { name: 'الرئيسية', exact: true }).click();
  await shortcut.click();
  await expect(maker).toContainText('−');
});
