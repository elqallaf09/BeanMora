import { openCoffeeShortcut } from './navigation';
import { expect, test } from '@playwright/test';

test('roast helper asks a few questions and suggests a plan for the roaster and coffee', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/equipment_models') ? [{ id: 'abababab-abab-4bab-abab-abababababab', name: 'Fresh Roast SR800', category: 'roaster', requires_review: false, specifications: {} }] : [];
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': data.length ? '0-0/1' : '*/0', 'access-control-expose-headers': 'content-range' }, body: JSON.stringify(data) });
  });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await openCoffeeShortcut(page, 'مختبر التحميص');
  const helper = page.getByTestId('roast-advisor');
  await helper.getByRole('button', { name: 'ابدأ', exact: true }).click();
  await helper.getByRole('button', { name: /SR800/ }).click();
  await helper.getByRole('button', { name: 'سأجيب بنفسي', exact: true }).click();
  await helper.getByRole('button', { name: 'طبيعية (مجففة)', exact: true }).click();
  await helper.getByRole('button', { name: 'عالٍ (1600 م فأكثر)', exact: true }).click();
  await helper.getByRole('button', { name: 'لا أعرف', exact: true }).click();
  await helper.getByRole('button', { name: 'إسبريسو', exact: true }).click();
  await helper.getByRole('button', { name: 'متوسط', exact: true }).click();
  await helper.getByLabel('وزن البن الأخضر (غ)', { exact: true }).fill('120');
  await helper.getByRole('button', { name: 'اعرض الخطة', exact: true }).click();
  const plan = page.getByTestId('roast-plan');
  await expect(plan).toContainText('حمصة متوسطة للإسبريسو');
  await expect(plan).toContainText('6–9 د');
  await expect(plan).toContainText('20–25%');
  await expect(plan).toContainText('المروحة والحرارة');
  await expect(plan).toContainText('الطبيعية والعسلية');
  await expect(plan).toContainText('الدفعة 120 غ');
  await plan.screenshot({ path: info.outputPath('roast-plan-ar.png') });
  await helper.getByRole('button', { name: 'رجوع', exact: true }).click();
  await expect(helper.getByLabel('وزن البن الأخضر (غ)', { exact: true })).toHaveValue('120');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
