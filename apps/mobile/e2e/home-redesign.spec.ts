import { expect, test } from '@playwright/test';
import { setLanguage } from './settings';

test('bottom navigation paints the home indicator inset exactly once', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'This test uses Chromium safe-area emulation.');
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34 } });
  await page.route('https://mobilefixture.supabase.co/**', route => route.fulfill({ json: [] }));
  await page.goto('/');
  const bottom = page.getByTestId('bottom-navigation');
  await expect(bottom).toHaveCSS('padding-bottom', '34px');
  await expect.poll(() => bottom.evaluate(bar => window.innerHeight - bar.getBoundingClientRect().bottom)).toBe(0);
  await expect(bottom).toHaveCSS('background-color', 'rgb(243, 233, 220)');
});

for (const width of [320, 390, 834]) test(`calm home preserves branding, navigation and search at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 834 ? 600 : 844 });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const searches: string[] = [];
  await page.route('https://mobilefixture.supabase.co/**', async route => {
    if (route.request().url().includes('/rpc/search_public_recipes')) searches.push(route.request().postDataJSON()?.p_query ?? '');
    await route.fulfill({ contentType: 'application/json', body: '[]', headers: { 'content-range': '*/0', 'access-control-expose-headers': 'content-range' } });
  });
  await page.goto('/');
  await expect(page.getByTestId('beanmora-brand')).toBeVisible();
  await expect(page.getByText('وش نحضّر اليوم؟', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('home-categories').getByRole('button')).toHaveCount(4);
  await expect(page.getByTestId('home-library').getByRole('button')).toHaveCount(4);
  const bottom = page.getByTestId('bottom-navigation');
  await expect(bottom).toHaveCSS('background-color', 'rgb(243, 233, 220)');
  const homeLabel = bottom.getByText('الرئيسية', { exact: true });
  const accountLabel = bottom.getByText('حسابي', { exact: true });
  await expect(homeLabel).toHaveCSS('color', 'rgb(23, 107, 101)');
  await expect(accountLabel).toHaveCSS('color', 'rgb(107, 90, 77)');
  await expect(bottom.getByRole('button')).toHaveCount(4);
  expect(await bottom.getByRole('button').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')))).toEqual(['الرئيسية', 'اكتشف', 'BeanMora', 'حسابي']);
  const logo = bottom.getByRole('button', { name: 'BeanMora', exact: true });
  // Four equal tabs: the logo sits in the third slot instead of the exact centre.
  const box = await logo.boundingBox();
  expect(box!.width).toBeGreaterThan(0);
  await expect(logo.getByRole('img')).toBeVisible();
  await page.screenshot({ path: info.outputPath('home-top.png') });
  // Decorative artwork must never intercept the real hero action.
  await page.getByTestId('home-hero').getByRole('button', { name: 'استكشف الآن', exact: true }).click();
  await expect(page.getByTestId('screen-beans')).toBeVisible();
  // Library pages open from Home, so Home stays selected.
  await expect(homeLabel).toHaveCSS('color', 'rgb(23, 107, 101)');
  await bottom.getByRole('button', { name: 'الرئيسية', exact: true }).click();
  await page.getByTestId('home-library').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('home-library.png') });
  await page.getByRole('button', { name: 'إضافة جديد', exact: true }).click();
  await page.getByTestId('home-add-menu').getByRole('button', { name: 'إضافة بن', exact: true }).click();
  await expect(page.getByText('سجّل دخولك لإضافة وصفة أو بن وصورته.', { exact: true })).toBeVisible();
  await bottom.getByRole('button', { name: 'الرئيسية', exact: true }).click();
  await page.getByTestId('home-search-input').fill('فراولة');
  await page.getByTestId('home-search-input').press('Enter');
  await expect.poll(() => searches).toContain('فراولة');
  await bottom.getByRole('button', { name: 'الرئيسية', exact: true }).click();
  await page.getByTestId('home-expert').click();
  await expect(page.getByTestId('coffee-assistant')).toBeVisible();
  await bottom.getByRole('button', { name: 'الرئيسية', exact: true }).click();
  await setLanguage(page, 'en');
  await expect(page.getByText('What shall we brew today?', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('home-categories').getByRole('button')).toHaveCount(4);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByTestId('settings-screen').getByRole('button', { name: 'Dark', exact: true }).click();
  await page.getByTestId('settings-screen').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
  await expect(page.getByTestId('home-hero')).toBeInViewport();
  await expect(bottom).toHaveCSS('background-color', 'rgb(41, 34, 28)');
  await expect(bottom.getByText('Home', { exact: true })).toHaveCSS('color', 'rgb(141, 211, 190)');
  await expect.poll(() => page.getByTestId('home-scroll').evaluate(node => {
    for (let current: Element | null = node; current; current = current.parentElement) if (Number(getComputedStyle(current).opacity) < 1) return false;
    return true;
  })).toBe(true);
  await page.screenshot({ path: info.outputPath('home-dark-en.png') });
  await page.getByTestId('home-hero').getByRole('button', { name: 'Explore now', exact: true }).click();
  await expect(page.getByTestId('screen-beans')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
