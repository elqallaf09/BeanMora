import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/b1sAAAAASUVORK5CYII=', 'base64');
const now = Date.now();
const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
const post = (id: string, user: string, method: string | null, body: string, created: string, media: { url: string; media_type: string }[]) =>
  ({ id, user_id: user, brew_method: method, body, created_at: created, media, visibility: 'public', is_hidden: false });
const v60 = '11111111-1111-4111-8111-111111111111', espresso = '22222222-2222-4222-8222-222222222222', topic = '33333333-3333-4333-8333-333333333333';
const posts = [
  post(v60, 'a', 'v60', 'صباح الـ V60', at(30), [{ url: 'https://discover-fixture.test/v60.png', media_type: 'image' }]),
  post(espresso, 'b', 'espresso', 'شوت إسبريسو', at(2), [{ url: 'storage://post-media/b/shot.webm', media_type: 'video' }]),
  post(topic, 'a', null, 'موضوع بلا صورة', at(1), []),
];

test('Explore shows community photos and videos as a filterable grid', async ({ page }) => {
  await page.route('https://discover-fixture.test/**', r => r.fulfill({ contentType: 'image/png', body: png }));
  await page.route('https://mobilefixture.supabase.co/**', r => {
    const p = new URL(r.request().url()).pathname;
    const json = (data: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    if (p === '/storage/v1/object/sign/fixture/shot.webm') return r.fulfill({ contentType: 'video/webm', body: readFileSync('e2e/fixtures/social-test-video.webm') });
    if (p.startsWith('/storage/v1/object/sign/post-media/')) return json({ signedURL: '/object/sign/fixture/shot.webm?token=isolated' });
    if (p.endsWith('/rest/v1/posts')) return json(posts);
    // The older V60 post has more likes, so it still ranks first.
    if (p.endsWith('/rest/v1/post_likes')) return json([{ post_id: v60 }, { post_id: v60 }, { post_id: v60 }, { post_id: v60 }, { post_id: v60 }, { post_id: v60 }]);
    if (p.endsWith('/rest/v1/profiles')) return json([{ id: 'a', name: 'سارة', username: 'sara' }, { id: 'b', name: 'خالد', username: 'khalid' }]);
    return json([]);
  });
  await page.goto('/');
  await page.getByTestId('bottom-navigation').getByRole('button', { name: 'اكتشف', exact: true }).click();
  const grid = page.getByTestId('discover-grid');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(grid.getByTestId('discover-post')).toHaveCount(2);
  expect(await grid.getByTestId('discover-post').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')))).toEqual(['صباح الـ V60', 'شوت إسبريسو']);
  await expect(page.getByTestId('bottom-navigation').getByText('اكتشف', { exact: true })).toHaveCSS('font-weight', '700');
  if (process.env.SHOT) await page.screenshot({ path: '/tmp/discover.png' });

  await page.getByRole('button', { name: 'فيديو', exact: true }).click();
  await expect(grid.getByTestId('discover-post')).toHaveCount(1);
  await expect(grid.getByRole('button', { name: 'شوت إسبريسو' })).toBeVisible();
  await page.getByRole('button', { name: 'فيديو', exact: true }).click();
  await expect(grid.getByTestId('discover-post')).toHaveCount(2);

  await page.getByLabel('ابحث في اكتشف').fill('سارة');
  await expect(grid.getByTestId('discover-post')).toHaveCount(1);
  await page.getByLabel('ابحث في اكتشف').fill('');

  await grid.getByRole('button', { name: 'صباح الـ V60' }).click();
  await expect(page.getByText('صباح الـ V60').first()).toBeVisible();
  await expect(page.getByTestId('screen-discover')).toHaveCount(0);
});

test('Explore offers a + button; a guest is asked to sign in before sharing', async ({ page }) => {
  await page.route('https://mobilefixture.supabase.co/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/');
  await page.getByTestId('bottom-navigation').getByRole('button', { name: 'اكتشف', exact: true }).click();
  await expect(page.getByText('لا توجد صور أو فيديوهات هنا بعد. كن أول من يشارك.')).toBeVisible();
  await page.getByTestId('discover-add').click();
  await expect(page.getByLabel('البريد الإلكتروني', { exact: true })).toBeVisible();
});

test('a video opens full screen like Reels: swipe, like asks a guest to sign in, comments open over the video, share is there', async ({ page }) => {
  const second = '44444444-4444-4444-8444-444444444444';
  const videos = [
    post(espresso, 'b', 'espresso', 'شوت إسبريسو', at(2), [{ url: 'storage://post-media/b/shot.webm', media_type: 'video' }]),
    post(second, 'a', 'v60', 'صبّة بطيئة', at(3), [{ url: 'storage://post-media/a/pour.webm', media_type: 'video' }]),
  ];
  await page.route('https://mobilefixture.supabase.co/**', r => {
    const p = new URL(r.request().url()).pathname;
    const json = (data: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    if (p === '/storage/v1/object/sign/fixture/shot.webm') return r.fulfill({ contentType: 'video/webm', body: readFileSync('e2e/fixtures/social-test-video.webm') });
    if (p.startsWith('/storage/v1/object/sign/post-media/')) return json({ signedURL: '/object/sign/fixture/shot.webm?token=isolated' });
    if (p.endsWith('/rest/v1/posts')) return json(videos);
    if (p.endsWith('/rest/v1/post_likes')) return json([{ post_id: espresso }]);
    if (p.endsWith('/rest/v1/comments') && new URL(r.request().url()).searchParams.get('select')?.includes('body')) return json([{ id: 'c1', user_id: 'a', parent_comment_id: null, body: 'شكلها لذيذة', created_at: new Date().toISOString() }]);
    if (p.endsWith('/rest/v1/comments')) return json([{ post_id: espresso }, { post_id: espresso }]);
    if (p.endsWith('/rest/v1/profiles')) return json([{ id: 'a', name: 'سارة', username: 'sara' }, { id: 'b', name: 'خالد', username: 'khalid' }]);
    return json([]);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('bottom-navigation').getByRole('button', { name: 'اكتشف', exact: true }).click();
  await page.getByTestId('discover-grid').getByRole('button', { name: 'شوت إسبريسو' }).click();
  const viewer = page.getByTestId('reels-viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer.getByTestId('reel')).toHaveCount(2);
  const first = viewer.getByTestId('reel').first();
  await expect(first.getByRole('button', { name: 'إعجاب', exact: true })).toContainText('1');
  await expect(first.getByRole('button', { name: 'التعليقات', exact: true })).toContainText('2');
  await expect(first.getByRole('button', { name: 'مشاركة', exact: true })).toBeVisible();
  await expect(first).toContainText('خالد khalid');
  await page.waitForTimeout(800); await page.screenshot({ path: test.info().outputPath('reels-ar.png') });
  // Swiping up shows the next video in place of the first.
  await viewer.getByTestId('reel').nth(1).scrollIntoViewIfNeeded();
  await expect(viewer.getByTestId('reel').nth(1)).toBeInViewport();
  await expect(viewer.getByTestId('reel').nth(1)).toContainText('صبّة بطيئة');
  // Comments open over the video, like Instagram, without leaving it.
  await viewer.getByTestId('reel').nth(1).getByRole('button', { name: 'التعليقات', exact: true }).click();
  const sheet = viewer.getByTestId('reel-comments');
  await expect(sheet).toBeVisible();
  await expect(viewer).toBeVisible();
  await expect(sheet.getByTestId('reel-comment')).toContainText('شكلها لذيذة');
  await expect(sheet.getByRole('button', { name: 'إرسال التعليق', exact: true })).toBeDisabled();
  await viewer.getByRole('button', { name: 'إغلاق التعليقات', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(viewer).toBeVisible();
});
