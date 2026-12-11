import { expect, test, type Page, type Route } from '@playwright/test';

const emptyText = 'لا توجد صور أو فيديوهات هنا بعد. كن أول من يشارك.';
const cover = 'https://discover-fixture.test/cover.png';
const post = (index: number) => ({
  id: String(index), user_id: 'member', body: 'صورة رقم ' + index, brew_method: 'v60',
  created_at: '2026-12-11T10:00:00Z', media: [{ url: cover, media_type: 'image' }],
});
const recipe = {
  id: '11111111-1111-4111-8111-111111111111', title: 'Morning cup', title_ar: 'كوب الصباح',
  brew_method: 'v60', visibility: 'public', cover_image_url: cover,
  cover_image_usage_status: 'rights_confirmed', cover_image_permission_ref: 'fixture',
};

type Source = 'posts' | 'recipes';
type Respond = (source: Source, route: Route, attempt: number) => Promise<void>;
const json = (route: Route, data: unknown, status = 200) => route.fulfill({ json: data, status });
const screen = (page: Page) => page.getByTestId('screen-discover');
const enter = (page: Page) => page.getByTestId('bottom-navigation').getByRole('button', { name: 'اكتشف', exact: true }).click();

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

async function fixture(page: Page, respond: Respond) {
  const calls = { posts: 0, recipes: 0 };
  await page.route(cover, r => r.fulfill({ contentType: 'image/png', body: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/b1sAAAAASUVORK5CYII=', 'base64') }));
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = new URL(route.request().url());
    // The home catalog also reads recipes. Only intercept Discover's two bounded queries.
    if (url.pathname === '/rest/v1/posts' && url.searchParams.get('limit') === '120') {
      return respond('posts', route, ++calls.posts);
    }
    if (url.pathname === '/rest/v1/recipes' && url.searchParams.get('limit') === '60') {
      return respond('recipes', route, ++calls.recipes);
    }
    return json(route, []);
  });
  await page.goto('/');
  await enter(page);
  return calls;
}

test('an empty post response keeps the skeleton until slow recipes arrive', async ({ page }) => {
  const pending = gate();
  const calls = await fixture(page, async (source, route) => {
    if (source === 'posts') return json(route, []);
    await pending.promise;
    return json(route, [recipe]);
  });
  try {
    await expect.poll(() => calls).toEqual({ posts: 1, recipes: 1 });
    // Exercise a user action after the fast empty response; the grid must still be pending.
    await screen(page).getByRole('textbox').fill('الصباح');
    await expect(screen(page).getByTestId('discover-skeleton')).toHaveCount(9);
    await expect(screen(page).getByText(emptyText)).toHaveCount(0);
    await expect(screen(page).getByRole('button', { name: 'أضف صورة أو فيديو' })).toHaveCount(0);
  } finally { pending.release(); }
  await expect(screen(page).getByRole('button', { name: recipe.title_ar })).toBeVisible();
  await expect(screen(page).getByTestId('discover-skeleton')).toHaveCount(0);
});

for (const failed of ['posts', 'recipes'] as const) {
  test('only failed ' + failed + ' retry while the other source stays usable', async ({ page }) => {
    const pending = gate();
    const calls = await fixture(page, async (source, route, attempt) => {
      if (source === failed && attempt === 1) {
        await pending.promise;
        return json(route, { message: 'temporarily unavailable' }, 503);
      }
      return json(route, source === 'posts' ? [post(1)] : [recipe]);
    });
    const healthyTile = screen(page).getByTestId(failed === 'posts' ? 'discover-recipe' : 'discover-post');
    try {
      await expect(healthyTile).toBeVisible();
      await expect(screen(page).getByText('جارٍ التحميل…')).toBeVisible();
      await expect(screen(page).getByRole('alert')).toHaveCount(0);
    } finally { pending.release(); }
    await expect(screen(page).getByRole('alert')).toHaveText(failed === 'posts' ? 'تعذّر تحميل المنشورات.' : 'تعذّر تحميل الوصفات.');
    await expect(healthyTile).toBeVisible();
    await expect(screen(page).getByText(emptyText)).toHaveCount(0);
    await screen(page).getByRole('button', { name: 'إعادة المحاولة' }).click();
    await expect(screen(page).getByTestId('discover-recipe')).toBeVisible();
    await expect(screen(page).getByTestId('discover-post')).toBeVisible();
    await expect(screen(page).getByRole('alert')).toHaveCount(0);
    expect(calls).toEqual({ posts: failed === 'posts' ? 2 : 1, recipes: failed === 'recipes' ? 2 : 1 });
  });
}

test('a recipe error with no posts becomes empty only after a successful retry', async ({ page }) => {
  const retry = gate();
  const calls = await fixture(page, async (source, route, attempt) => {
    if (source === 'posts') return json(route, []);
    if (attempt === 1) return route.abort('internetdisconnected');
    await retry.promise;
    return json(route, []);
  });
  const grid = screen(page);
  try {
    await expect(grid.getByRole('alert')).toHaveText('تعذّر تحميل الوصفات.');
    await expect(grid.getByText(emptyText)).toHaveCount(0);
    await grid.getByRole('button', { name: 'إعادة المحاولة' }).click();
    await expect(grid.getByTestId('discover-skeleton')).toHaveCount(9);
    await expect(grid.getByText(emptyText)).toHaveCount(0);
  } finally { retry.release(); }
  await expect(grid.getByText(emptyText)).toBeVisible();
  await expect(grid.getByRole('alert')).toHaveCount(0);
  expect(calls).toEqual({ posts: 1, recipes: 2 });
});

test('a disconnected refresh keeps the grid and recovers after the connection returns', async ({ page, context }) => {
  let offline = false;
  const failures: string[] = [];
  page.on('requestfailed', req => {
    if (req.failure()?.errorText.includes('INTERNET_DISCONNECTED')) failures.push(new URL(req.url()).pathname);
  });
  const calls = await fixture(page, (source, route, attempt) => {
    if (offline) return route.continue(); // Chromium's offline network layer handles these requests.
    return json(route, source === 'posts' ? [post(attempt)] : [recipe]);
  });
  const grid = screen(page);
  await expect(grid.getByTestId('discover-recipe')).toBeVisible();
  await expect(grid.getByRole('button', { name: post(1).body })).toBeVisible();
  offline = true;
  await context.setOffline(true);
  await grid.getByRole('button', { name: 'تحديث', exact: true }).click();
  await expect(grid.getByRole('alert')).toHaveText('تعذّر تحميل اكتشف. أعد المحاولة.');
  expect(failures).toEqual(expect.arrayContaining(['/rest/v1/posts', '/rest/v1/recipes']));
  await expect(grid.getByRole('button', { name: post(1).body })).toBeVisible();
  await expect(grid.getByTestId('discover-recipe')).toBeVisible();
  await expect(grid.getByText(emptyText)).toHaveCount(0);
  await expect(grid.getByTestId('discover-skeleton')).toHaveCount(0);
  await context.setOffline(false);
  offline = false;
  await grid.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(grid.getByRole('button', { name: post(3).body })).toBeVisible();
  await expect(grid.getByRole('button', { name: post(1).body })).toHaveCount(0);
  await expect(grid.getByRole('alert')).toHaveCount(0);
  expect(calls).toEqual({ posts: 3, recipes: 3 });
});

test('a refresh supersedes the unfinished recipe request', async ({ page }) => {
  const old = gate();
  const calls = await fixture(page, async (source, route, attempt) => {
    if (source === 'posts') return json(route, [post(attempt)]);
    if (attempt === 1) {
      await old.promise;
      return json(route, []);
    }
    return json(route, [recipe]);
  });
  try {
    await expect(screen(page).getByRole('button', { name: post(1).body })).toBeVisible();
    const cancelled = page.waitForEvent('requestfailed', req =>
      req.url().includes('/rest/v1/recipes?') && req.failure()?.errorText === 'net::ERR_ABORTED');
    await screen(page).getByRole('button', { name: 'تحديث', exact: true }).click();
    await cancelled;
    await expect(screen(page).getByRole('button', { name: post(2).body })).toBeVisible();
  } finally { old.release(); }
  await expect(screen(page).getByTestId('discover-recipe')).toBeVisible();
  expect(calls).toEqual({ posts: 2, recipes: 2 });
});

test('a tablet can search all 120 posts while recipes are pending under CPU throttling', async ({ page, context }) => {
  await page.setViewportSize({ width: 600, height: 1024 });
  const cpu = await context.newCDPSession(page);
  await cpu.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const pending = gate();
  const posts = Array.from({ length: 120 }, (_, i) => post(i + 1));
  const calls = await fixture(page, async (source, route) => {
    if (source === 'posts') return json(route, posts);
    await pending.promise;
    return json(route, []);
  });
  try {
    const grid = screen(page);
    await expect(grid.getByRole('button', { name: post(1).body, exact: true })).toBeVisible();
    // Offscreen cells (including their media) must not all mount at once.
    const mounted = grid.getByTestId('discover-post');
    expect(await mounted.count()).toBeLessThan(120);
    const list = grid.getByTestId('discover-grid');
    await list.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await expect(grid.getByRole('button', { name: post(120).body, exact: true })).toBeInViewport();
    expect(await mounted.count()).toBeLessThan(120);
    await list.evaluate(node => { node.scrollTop = 0; });
    const search = grid.getByRole('textbox');
    await expect(search).toBeInViewport();
    await search.click();
    await search.pressSequentially('120');
    await expect(grid.getByTestId('discover-post')).toHaveCount(1);
    await expect(grid.getByRole('button', { name: post(120).body, exact: true })).toBeVisible();
    await expect(search).toBeFocused();
    expect(calls).toEqual({ posts: 1, recipes: 1 });
  } finally { pending.release(); }
});
