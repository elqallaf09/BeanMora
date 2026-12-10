import { expect, test, type Page, type Route } from '@playwright/test';
import { openRecipeLibrary, settleScreen } from './navigation';
import { setLanguage } from './settings';

// Isolated fixtures, never written to the production catalog.
const hand = {
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', slug: 'iced-hand-fixture',
  title: 'Iced hand recipe fixture', title_ar: 'وصفة يدوية مثلجة للاختبار',
  visibility: 'public', brew_method: 'pour_over', recipe_type: 'official_roaster', source_author_name: 'Fixture roaster',
  dose_grams: 20, water_grams: 150, water_temp_c: 92, total_time_seconds: 125, flavor_notes: ['strawberry', 'Jam'],
  grinder_setting: 'Not stated on the page (no grind size or grinder setting given).',
  source_brew_parameters: { discovery: { serving_style: 'iced' } },
  pours: [1, 2, 3].map(n => ({ pour_number: n, water_grams: 50, start_at_seconds: null, is_bloom: false })),
  steps: [], sources: [], equipment: [],
};
const machine = (n: number, grind: number) => ({
  id: `eeeeeeee-eeee-4eee-8eee-00000000000${n}`, slug: `xbloom-fixture-${n}`, title: `xBloom fixture ${n}`, title_ar: null,
  visibility: 'public', brew_method: 'xbloom', recipe_type: 'official', dose_grams: 15, grinder_setting: String(grind), flavor_notes: [],
  source_brew_parameters: { model: 'Studio', cup_type: 'OMNI', dose: 15, grind_size: grind, discovery: { serving_style: 'iced' },
    pours: [40, 55, 55].map((volume, i) => ({ volume, temperature: 90, flow_rate: 3.2, pause_seconds: i === 0 ? 35 : 20, pattern_code: 2 })) },
  pours: [], steps: [], sources: [], equipment: [],
});

async function reply(route: Route, data: unknown[]) {
  await route.fulfill({ status: 200, contentType: 'application/json',
    headers: { 'content-range': data.length ? `0-${data.length - 1}/${data.length}` : '*/0', 'access-control-expose-headers': 'content-range' },
    body: JSON.stringify(data) });
}
async function openHandRecipe(page: Page, saved: unknown[] = []) {
  const asked: string[] = [];
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = decodeURIComponent(route.request().url()), path = new URL(route.request().url()).pathname;
    if (url.includes('converted_from_recipe_id')) return reply(route, saved);
    if (!path.endsWith('/rpc/search_public_recipes') && !path.endsWith('/recipes')) return reply(route, []);
    const body = route.request().postData() ?? '';
    const forMachine = /xbloom/i.test(url + body) && !/iced-hand|Iced hand/i.test(url + body);
    if (forMachine) asked.push(url + body);
    return reply(route, forMachine ? [machine(1, 48), machine(2, 52), machine(3, 50)] : [hand]);
  });
  await page.goto('/');
  await openRecipeLibrary(page, 'ar');
  await page.getByTestId('recipe-catalog').getByRole('button', { name: hand.title_ar, exact: true }).click();
  await expect(page.getByTestId('recipe-detail')).toBeVisible();
  await settleScreen(page, 'recipe-detail');
  return asked;
}

test('a hand pour-over recipe converts into an xBloom recipe with its own amounts', async ({ page }) => {
  const asked = await openHandRecipe(page);
  const detail = page.getByTestId('recipe-detail');
  // A source that says it gave no grind shows no grind card.
  await expect(detail.getByTestId('recipe-source-facts')).not.toContainText('Not stated');
  await detail.getByRole('button', { name: 'حوّلها لوصفة xBloom' }).click();
  // A filter recipe has no separate source button; the source sits in the conversion card.
  await expect(detail.getByRole('button', { name: 'فتح مصدر الوصفة', exact: true })).toHaveCount(0);
  await detail.getByRole('button', { name: 'حوّل الوصفة', exact: true }).click();
  const card = detail.getByTestId('xbloom-generated');
  await expect(card).toBeVisible();
  expect(asked.length).toBeGreaterThan(0);
  await expect(card.getByTestId('xbloom-converted-notice')).toContainText('وصفة يدوية مثلجة للاختبار');
  await expect(card).toContainText('20 g');
  await expect(card).toContainText('150 ml');
  await expect(card).toContainText('92°C');
  await expect(card).toContainText('xBloom Studio · Omni · بارد ومثلج');
  await expect(card.getByText(/صبة · \u2066?50 ml/)).toHaveCount(2);
});

test('buttons are teal; only an unselected choice stays outlined', async ({ page }) => {
  await openHandRecipe(page);
  const detail = page.getByTestId('recipe-detail');
  const bg = (name: string) => detail.getByRole('button', { name, exact: true }).first().evaluate(node => getComputedStyle(node).backgroundColor);
  await detail.getByRole('button', { name: 'حوّلها لوصفة xBloom' }).click();
  const tealValue = await bg('حوّل الوصفة');
  expect(tealValue).not.toBe('rgba(0, 0, 0, 0)');
  for (const name of ['Studio', 'حفظ الوصفة على الجهاز']) expect(await bg(name)).toBe(tealValue);
  // Tasting notes read in Arabic, including jam.
  await expect(detail.getByText('مربى', { exact: true })).toBeVisible();
  await expect(detail.getByText('Jam', { exact: true })).toHaveCount(0);
  expect(await bg('Original')).not.toBe(tealValue);
});

test('saving to xBloom while signed out asks to sign in in a dialog that leads to the account page', async ({ page }) => {
  await openHandRecipe(page);
  const detail = page.getByTestId('recipe-detail');
  await detail.getByRole('button', { name: 'حوّلها لوصفة xBloom' }).click();
  await detail.getByRole('button', { name: 'حوّل الوصفة', exact: true }).click();
  await detail.getByTestId('xbloom-generated').getByRole('button', { name: 'افتح في xBloom', exact: true }).click();
  const dialog = page.getByTestId('confirm-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('سجّل الدخول أولًا');
  await dialog.getByRole('button', { name: 'ليس الآن', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await detail.getByTestId('xbloom-generated').getByRole('button', { name: 'افتح في xBloom', exact: true }).click();
  await page.getByTestId('confirm-dialog').getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page.getByTestId('recipe-detail')).toHaveCount(0);
});

test('a conversion is kept for everyone: a saved one opens ready, a new one asks a guest to sign in to save it', async ({ page }) => {
  const ready = { ...machine(9, 47), id: 'eeeeeeee-eeee-4eee-8eee-000000000009', title: 'Iced hand recipe fixture · xBloom Studio', title_ar: 'وصفة يدوية مثلجة للاختبار · xBloom Studio',
    recipe_type: 'community', source_brew_parameters: { ...machine(9, 47).source_brew_parameters, cup_type: 'xPod', converted_from_recipe_id: hand.id } };
  await openHandRecipe(page, [ready]);
  const detail = page.getByTestId('recipe-detail');
  await detail.getByRole('button', { name: 'حوّلها لوصفة xBloom' }).click();
  await expect(detail.getByTestId('xbloom-saved-conversions')).toContainText('Studio · xPod');
  await detail.getByRole('button', { name: 'حوّل الوصفة', exact: true }).click();
  await expect(detail.getByTestId('xbloom-generated')).toBeVisible();
  await expect(detail.getByText('سجّل دخولك لنحفظها في صفحة البن ويجدها الجميع جاهزة.', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: 'xPod', exact: true }).click();
  await detail.getByRole('button', { name: 'افتح وصفة xBloom الجاهزة', exact: true }).click();
  await expect(page.getByText('وصفة يدوية مثلجة للاختبار · xBloom Studio', { exact: true }).filter({ visible: true }).first()).toBeVisible();
});
