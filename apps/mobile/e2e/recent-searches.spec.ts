import { test, expect } from '@playwright/test';

test('home search keeps recent searches with remove and clear', async ({ page }) => {
  await page.route('https://mobilefixture.supabase.co/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/');
  await expect(page.getByText('أهلًا بك', { exact: true })).toHaveCount(0);
  const input = page.getByTestId('home-search-input');
  for (const text of ['إثيوبيا', 'V60']) {
    await page.goto('/');
    await input.fill(text); await input.press('Enter');
    await expect.poll(() => page.evaluate(t => (localStorage.getItem('beanmora-recent-searches') ?? '').includes(t), text)).toBe(true);
  }
  await page.goto('/');
  await input.click();
  const list = page.getByTestId('recent-searches');
  await expect(list).toBeVisible();
  await expect(list.getByRole('button', { name: 'V60', exact: true })).toBeVisible();
  await expect(list.getByRole('button', { name: 'إثيوبيا', exact: true })).toBeVisible();
  await list.getByRole('button', { name: 'حذف «V60» من البحث الأخير' }).click();
  await expect(list.getByRole('button', { name: 'V60', exact: true })).toHaveCount(0);
  await list.getByRole('button', { name: 'مسح الكل' }).click();
  await expect(page.getByTestId('recent-searches')).toHaveCount(0);
});
