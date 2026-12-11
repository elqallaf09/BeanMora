import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
import { setLanguage } from './settings';
import { selectProfileExtra } from './profile-navigation';
import { voiceDuration } from '../../../supabase/functions/verify-direct-audio/duration';

test.use({ permissions: ['microphone'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

const uid = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const thread = '33333333-3333-4333-8333-333333333333', ownPost = '44444444-4444-4444-8444-444444444444';
const legacyPost = '55555555-5555-4555-8555-555555555555', privatePost = '66666666-6666-4666-8666-666666666666';
const galleryId = '77777777-7777-4777-8777-777777777777';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/b1sAAAAASUVORK5CYII=', 'base64');
const encoded = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
const date = () => new Date().toISOString(), tomorrow = () => new Date(Date.now() + 86400000).toISOString();
async function fixture(page: Page, { reviewer = false, expiresSoon = false } = {}) {
  const profile = { id: uid, name: 'Coffee Owner', username: 'owner', avatar_url: null, is_private: false, share_collection: true };
  const friend = { id: other, name: 'Coffee Friend', username: 'friend', avatar_url: null, is_private: false };
  const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'owner@example.test', is_anonymous: false, app_metadata: { provider: 'email' }, user_metadata: {}, identities: [], created_at: date() };
  const token = `${encoded({ alg: 'HS256', typ: 'JWT' })}.${encoded({ sub: uid, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 7200 })}.isolated_signature`;
  const post = (id: string, body: string, extra: Record<string, unknown> = {}) => ({ id, user_id: uid, body, content_language: 'en', created_at: date(), recipe_id: null, roast_profile_id: null, roast: null, brew_log_id: null, bean_id: null, brew_method: null, dose_grams: null, water_grams: null, actual_time_seconds: null, outcome: null, content_type: 'topic', primary_media_path: null, visibility: 'public', is_hidden: false, media: [] as { url: string; media_type: string }[], ...extra });
  const posts = [post(ownPost, 'My first coffee topic', { brew_method: 'espresso' }), post(legacyPost, 'Legacy coffee photos', { content_type: 'image', media: [{ url: 'https://social-photo-fixture.test/one.png', media_type: 'image' }, { url: 'https://social-photo-fixture.test/two.png', media_type: 'image' }] }), post(privatePost, 'My private coffee note', { visibility: 'private', is_hidden: true }), post('88888888-8888-4888-8888-888888888888', 'A friend’s coffee topic', { user_id: other })];
  const messages: Record<string, any>[] = expiresSoon ? [{ id: '99999999-9999-4999-8999-999999999999', conversation_id: thread, sender_id: other, kind: 'text', body: 'Short-lived test message', post_id: null, audio_path: null, duration_seconds: null, created_at: date(), expires_at: new Date(Date.now() + 12000).toISOString() }] : [];
  const stories: Record<string, any>[] = [];
  let photos: Record<string, any>[] = [{ id: galleryId, kind: 'extraction', image_url: 'storage://profile-gallery/' + uid + '/initial.png', image_path: uid + '/initial.png', caption: 'Original coffee extraction', created_at: date() }];
  let storyAudience = 'everyone';
  let audience = 'everyone', allowed = true, blocked = false, failPost = false, failSend = false, failPhoto = false, failReport = false, lostReportResponse = false;
  const reports: Record<string, any>[] = [], reportWrites: Record<string, any>[] = [];
  const postWrites: Record<string, any>[] = [], messageWrites: Record<string, any>[] = [], uploads: { bucket: string; path: string; bytes: Buffer }[] = [], profilePostQueries: URLSearchParams[] = [];
  const mediaChecks: Record<string, any>[] = []; let rejectMedia = false;
  const reply = (r: Route, data: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'x-supabase-api-version': '2024-01-01', 'access-control-expose-headers': 'x-supabase-api-version' }, body: JSON.stringify(data) });
  await page.route('https://social-photo-fixture.test/**', r => r.fulfill({ contentType: 'image/png', body: png }));
  await page.route('https://mobilefixture.supabase.co/**', r => {
    const url = new URL(r.request().url()), p = url.pathname, method = r.request().method();
    const body = () => r.request().postDataJSON();
    if (p.endsWith('/settings')) return reply(r, { external: { google: true, apple: false } });
    if (p.endsWith('/token')) return reply(r, { access_token: token, refresh_token: 'isolated_refresh', expires_in: 7200, token_type: 'bearer', user });
    if (p.endsWith('/user')) return reply(r, user);
    if (p === '/storage/v1/object/sign/fixture/coffee.webm') return r.fulfill({ contentType: 'video/webm', body: readFileSync('e2e/fixtures/social-test-video.webm') });
    if (p === '/storage/v1/object/sign/fixture/coffee.mp4') return r.fulfill({ contentType: 'video/mp4', body: readFileSync('e2e/fixtures/social-test-video.mp4') });
    if (p === '/storage/v1/object/sign/fixture/story.webm') return r.fulfill({ contentType: 'video/webm', body: uploads.find(u => u.bucket === 'coffee-stories')!.bytes });
    if (p.startsWith('/storage/v1/object/sign/coffee-stories/') && p.endsWith('.webm')) return reply(r, { signedURL: '/object/sign/fixture/story.webm?token=isolated' });
    if (p === '/storage/v1/object/sign/fixture/voice.webm') return r.fulfill({ contentType: 'audio/webm', body: uploads.find(u => u.bucket === 'direct-audio')!.bytes });
    if (p.startsWith('/storage/v1/object/sign/direct-audio/')) return reply(r, { signedURL: '/object/sign/fixture/voice.webm?token=isolated' });
    if (p.startsWith('/storage/v1/object/sign/post-media/') && p.endsWith('.webm')) return reply(r, { signedURL: '/object/sign/fixture/coffee.webm?token=isolated' });
    if (p.startsWith('/storage/v1/object/sign/post-media/') && p.endsWith('.mp4')) return reply(r, { signedURL: '/object/sign/fixture/coffee.mp4?token=isolated' });
    if (p === '/storage/v1/object/sign/fixture/photo.png') return r.fulfill({ contentType: 'image/png', body: png });
    if (p.startsWith('/storage/v1/object/sign/')) return reply(r, { signedURL: '/object/sign/fixture/photo.png?token=isolated' });
    if (p.startsWith('/storage/v1/object/') && method === 'POST') {
      const [bucket, ...path] = p.replace('/storage/v1/object/', '').split('/');
      uploads.push({ bucket, path: path.join('/'), bytes: r.request().postDataBuffer()! });
      return reply(r, { Key: bucket + '/' + path.join('/') });
    }
    if (p.startsWith('/storage/v1/object/') && method === 'DELETE') return reply(r, []);
    if (p.endsWith('/functions/v1/check-coffee-media')) {
      mediaChecks.push(body());
      return reply(r, String(body().path).includes('not-coffee') || rejectMedia ? { verdict: 'rejected', category: 'not_coffee', reason_ar: 'الصورة لا تظهر قهوة.', reason_en: 'The photo does not show coffee.' } : { verdict: 'allowed', category: 'coffee_drink' });
    }
    if (p.endsWith('/functions/v1/verify-direct-audio')) {
      const upload = uploads.find(x => x.path === body().path);
      return reply(r, { duration_seconds: voiceDuration(new Uint8Array(upload!.bytes)) });
    }
    if (p.endsWith('/profiles') && method === 'PATCH') { storyAudience = body().story_audience ?? storyAudience; return reply(r, []); }
    if (p.endsWith('/profiles') && url.searchParams.get('select') === 'story_audience') return reply(r, { story_audience: storyAudience });
    if (p.endsWith('/profiles')) return reply(r, url.searchParams.get('select') === 'username' ? { username: 'owner' } : [profile, friend]);
    if (p.endsWith('/rpc/get_member_profile')) return reply(r, { profile, is_owner: true, can_view: true, follower_count: 1, following_count: 1, relationship: null, equipment: [], inventory: [], recipes: [], favorites: [], comments: [], photos });
    if (p.endsWith('/rpc/search_member_profiles')) return reply(r, [profile, friend]);
    if (p.endsWith('/rpc/can_review_coffee_stories')) return reply(r, reviewer);
    if (p.endsWith('/rpc/can_direct_message')) return reply(r, allowed);
    if (p.endsWith('/rpc/start_direct_conversation')) return allowed ? reply(r, thread) : reply(r, { message: 'MESSAGES_CLOSED' }, 403);
    if (p.endsWith('/direct_conversations')) return reply(r, [{ id: thread, user_a: uid, user_b: other, created_at: date() }]);
    if (p.endsWith('/direct_messages')) {
      if (method === 'PATCH' || method === 'DELETE') {
        expect(url.searchParams.get('sender_id')).toBe('eq.' + uid);
        const id = url.searchParams.get('id')?.replace(/^eq\./, ''), row = messages.find(m => m.id === id)!;
        if (failSend) return reply(r, { message: 'isolated mutation failure' }, 503);
        if (method === 'PATCH') { row.body = body().body; row.edited_at = date(); }
        else { const index = messages.indexOf(row); if (index >= 0) messages.splice(index, 1); }
        return reply(r, { id });
      }
      if (method === 'POST') {
        const value = body(); messageWrites.push(value);
        if (failSend || !allowed) return reply(r, { message: 'isolated send failure' }, 503);
        const row = { ...value, created_at: date(), expires_at: tomorrow() }; messages.push(row); return reply(r, { id: row.id }, 201);
      }
      return reply(r, [...messages].filter(m => Date.parse(m.expires_at) > Date.now()).reverse());
    }
    if (p.endsWith('/blocks') && method === 'POST') { const duplicate = blocked; blocked = true; allowed = false; return reply(r, failSend ? { message: 'response lost after successful block' } : duplicate ? [] : body(), failSend ? 503 : 200); }
    if (p.endsWith('/blocks')) { expect(url.searchParams.get('blocker_id')).toBe('eq.' + uid); if (url.searchParams.has('blocked_id')) expect(url.searchParams.get('blocked_id')).toBe('eq.' + other); return reply(r, blocked ? [{ blocker_id: uid, blocked_id: other }] : []); }
    if (p.endsWith('/direct_message_preferences')) {
      if (method === 'POST') audience = body().audience;
      return reply(r, { audience });
    }
    if (p.endsWith('/reports')) {
      if (method === 'POST') {
        const value = body(); reportWrites.push(value);
        if (failReport) return reply(r, { message: 'isolated moderation outage' }, 503);
        if (reports.some(x => x.id === value.id)) return reply(r, { code: '23505' }, 409);
        reports.push(value);
        return lostReportResponse ? reply(r, { message: 'response lost after commit' }, 503) : reply(r, { id: value.id }, 201);
      }
      if (url.searchParams.get('target_type') === 'eq.story' && url.searchParams.get('status') === 'eq.open')
        return reply(r, reports.filter(x => x.target_type === 'story' && x.status === 'open'));
      return reply(r, reports.filter(x => 'eq.' + x.id === url.searchParams.get('id') && 'eq.' + x.reporter_id === url.searchParams.get('reporter_id')));
    }
    if (p.endsWith('/comments') && method === 'GET') return reply(r, [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', post_id: ownPost, user_id: other, body: 'A test coffee comment', created_at: date() }]);
    if (p.endsWith('/rpc/save_community_post')) {
      const value = body(); postWrites.push(value);
      if (failPost) return reply(r, { message: 'isolated post failure' }, 503);
      let row = posts.find(x => x.id === value.p_id);
      if (!row) { row = post(value.p_id, value.p_body); posts.unshift(row); }
      row.body = value.p_body;
      if (value.p_replace_media) { row.primary_media_path = value.p_media_path; row.content_type = value.p_media_type ?? 'topic'; row.media = value.p_media_path ? [{ url: 'storage://post-media/' + value.p_media_path, media_type: value.p_media_type }] : []; }
      return reply(r, row.id);
    }
    if (p.endsWith('/posts')) {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '');
      if (method === 'DELETE') { expect(url.searchParams.get('user_id')).toBe('eq.' + uid); const at = posts.findIndex(x => x.id === id); if (at >= 0) posts.splice(at, 1); return reply(r, { id }); }
      let rows = posts;
      if (url.searchParams.has('user_id')) { profilePostQueries.push(url.searchParams); rows = rows.filter(x => 'eq.' + x.user_id === url.searchParams.get('user_id')); }
      if (url.searchParams.has('visibility')) rows = rows.filter(x => x.visibility === 'public' && !x.is_hidden);
      if (id) rows = rows.filter(x => x.id === id);
      return reply(r, rows.slice(0, Number(url.searchParams.get('limit') ?? 60)));
    }
    if (p.endsWith('/coffee_stories')) {
      if (method === 'POST') { const row = { ...body(), status: 'approved', created_at: date(), expires_at: tomorrow(), review_reason: null, reviewed_at: null }; stories.push(row); return reply(r, { id: row.id }, 201); }
      if (method === 'DELETE') { const id = url.searchParams.get('id')?.replace(/^eq\./, ''); const at = stories.findIndex(s => s.id === id); if (at >= 0) stories.splice(at, 1); return reply(r, { id }); }
      let rows = stories;
      const author = url.searchParams.get('user_id');
      if (author?.startsWith('eq.')) rows = rows.filter(s => s.user_id === author.slice(3));
      if (author?.startsWith('neq.')) rows = rows.filter(s => s.user_id !== author.slice(4));
      const ids = url.searchParams.get('id');
      if (ids?.startsWith('in.(')) rows = rows.filter(s => ids.slice(4, -1).split(',').includes(s.id));
      if (url.searchParams.get('status')?.startsWith('eq.')) rows = rows.filter(s => 'eq.' + s.status === url.searchParams.get('status'));
      if (url.searchParams.get('reviewed_at') === 'is.null') rows = rows.filter(s => !s.reviewed_at);
      return reply(r, rows);
    }
    if (p.endsWith('/rpc/review_coffee_story')) { const v = body(), row = stories.find(s => s.id === v.p_id)!; row.status = v.p_approve ? 'approved' : 'rejected'; row.review_reason = v.p_reason; row.reviewed_at = date(); return reply(r, v.p_approve ? 'approved' : 'warned'); }
    if (p.endsWith('/social_sanctions')) return reply(r, null);
    if (p.endsWith('/profile_photos')) {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '');
      expect(url.searchParams.get('user_id')).toBe('eq.' + uid);
      if (failPhoto) return reply(r, { message: 'isolated gallery failure' }, 503);
      const row = photos.find(x => x.id === id)!;
      if (method === 'PATCH') { Object.assign(row, body()); if (body().image_path) row.image_url = 'storage://profile-gallery/' + body().image_path; return reply(r, { id }); }
      if (method === 'DELETE') { photos = photos.filter(x => x.id !== id); return reply(r, { id, image_path: row.image_path }); }
    }
    return reply(r, []);
  });
  return { mediaChecks, rejectMedia: (v: boolean) => { rejectMedia = v; }, posts, messages, stories, uploads, postWrites, messageWrites, profilePostQueries, reports, reportWrites, failReport: (v: boolean) => { failReport = v; }, loseReportResponse: (v: boolean) => { lostReportResponse = v; }, setAllowed: (v: boolean) => { allowed = v; }, failPost: (v: boolean) => { failPost = v; }, failSend: (v: boolean) => { failSend = v; }, failPhoto: (v: boolean) => { failPhoto = v; }, audience: () => audience, storyAudience: () => storyAudience };
}
async function login(page: Page) {
  await page.goto('/'); await setLanguage(page, 'en');
  await page.getByRole('button', { name: 'Open account', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('correct-current');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByTestId('member-profile')).toBeVisible();
}
async function direct(page: Page) {
  await page.getByRole('button', { name: 'My messages', exact: true }).click();
  await page.getByTestId('direct-messages').getByRole('button', { name: 'Coffee Friend @friend', exact: true }).click();
  await expect(page.getByLabel('Your message', { exact: true })).toBeVisible();
}
async function pickPhoto(page: Page, click: () => Promise<void>) {
  const chooser = page.waitForEvent('filechooser'); await click();
  await (await chooser).setFiles({ name: 'coffee.png', mimeType: 'image/png', buffer: png });
}

test('all own posts include private notes; commentary edits preserve legacy photos and deletion is confirmed', async ({ page }) => {
  const f = await fixture(page); await login(page);
  await page.getByTestId('profile-sections').getByRole('button', { name: 'Posts', exact: true }).click();
  // Posts open as Instagram's three-column grid; a tile opens that one post.
  const grid = page.getByTestId('profile-post-grid');
  await expect(grid.getByTestId('profile-grid-post').first()).toBeVisible();
  await grid.getByRole('button', { name: 'My private coffee note', exact: true }).click();
  await expect(page.getByText('My private coffee note', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to grid', exact: true }).click();
  await expect(grid).toBeVisible();
  await page.getByRole('tab', { name: 'List view', exact: true }).click();
  await expect(page.getByText('My private coffee note', { exact: true })).toBeVisible();
  expect(f.profilePostQueries.at(-1)!.has('is_hidden')).toBe(false);
  const own = page.getByTestId('community-post-' + ownPost);
  await expect(own).toContainText('Topic'); await expect(own).not.toContainText('Espresso');
  const legacy = page.getByTestId('community-post-' + legacyPost);
  await legacy.getByRole('button', { name: 'Post options', exact: true }).click();
  await page.getByTestId('own-post-menu').getByRole('button', { name: 'Edit post', exact: true }).click();
  const editor = page.getByTestId('community-composer');
  await expect(editor.getByRole('img', { name: 'Post media', exact: true })).toHaveCount(2);
  await editor.getByLabel('Write your experience', { exact: true }).fill('Updated commentary with the same two photos');
  await editor.getByRole('button', { name: 'Save post changes', exact: true }).click();
  await expect(legacy).toContainText('Updated commentary'); expect(f.postWrites.at(-1)!.p_replace_media).toBe(false); expect(f.posts.find(p => p.id === legacyPost)!.media).toHaveLength(2);
  await legacy.getByRole('button', { name: 'Post options', exact: true }).click();
  await page.getByTestId('own-post-menu').getByRole('button', { name: 'Delete post', exact: true }).click();
  await expect(legacy).toBeVisible();
  await page.getByRole('button', { name: 'Confirm delete post', exact: true }).click();
  await expect(legacy).toHaveCount(0);
  await page.reload(); await page.getByRole('button', { name: 'Account', exact: true }).click(); await page.getByTestId('profile-sections').getByRole('button', { name: 'Posts', exact: true }).click();
  await page.getByRole('tab', { name: 'List view', exact: true }).click();
  await expect(page.getByText('My private coffee note', { exact: true })).toBeVisible();
  await expect(legacy).toHaveCount(0);
});

test('clearing post media and discarding a draft wait for confirmation and cancel preserves the draft', async ({ page }) => {
  const f = await fixture(page); await login(page); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await page.getByRole('button', { name: 'Open experience composer', exact: true }).click();
  const editor = page.getByTestId('community-composer'), confirm = page.getByTestId('confirm-dialog');
  await expect(editor.getByRole('button', { name: /Attach brew/ })).toHaveCount(0);
  await editor.getByLabel('Write your experience', { exact: true }).fill('My unsaved coffee experience');
  await pickPhoto(page, () => editor.getByRole('button', { name: 'Photo', exact: true }).click());
  await editor.getByRole('button', { name: 'Remove media', exact: true }).click();
  await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor.getByRole('img', { name: 'Post media', exact: true })).toBeVisible();
  await editor.getByRole('button', { name: 'Remove media', exact: true }).click();
  await confirm.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(editor.getByRole('img', { name: 'Post media', exact: true })).toHaveCount(0);
  await editor.getByRole('button', { name: 'Close composer', exact: true }).click();
  await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor.getByLabel('Write your experience', { exact: true })).toHaveValue('My unsaved coffee experience');
  await editor.getByRole('button', { name: 'Close composer', exact: true }).click();
  await confirm.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(editor).toHaveCount(0); expect(f.postWrites).toHaveLength(0);
});

test('photo-only posts preserve a failed draft, retry one ID, and keep genuine media after reload', async ({ page }) => {
  const f = await fixture(page); await login(page); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await page.getByRole('button', { name: 'Open experience composer', exact: true }).click();
  const editor = page.getByTestId('community-composer');
  await pickPhoto(page, () => editor.getByRole('button', { name: 'Photo', exact: true }).click());
  await expect(editor.getByRole('img', { name: 'Post media', exact: true })).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Video', exact: true })).toBeVisible();
  f.failPost(true); await editor.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText('draft is kept');
  f.failPost(false); await editor.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(editor).toHaveCount(0); expect(f.postWrites[0].p_id).toBe(f.postWrites[1].p_id);
  expect(f.postWrites.at(-1)).toMatchObject({ p_body: '', p_media_type: 'image', p_brew_id: null });
  const published = page.getByTestId('community-post-' + f.postWrites.at(-1)!.p_id);
  await expect(published.getByRole('img')).toBeVisible(); await expect(published).not.toContainText('Espresso');
  await page.reload(); await page.getByRole('button', { name: 'BeanMora', exact: true }).click(); await expect(published).toBeVisible();
});

test('sharing to DM waits for explicit send, opens the post, and outside sharing uses the actual app link', async ({ page }) => {
  const f = await fixture(page); await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: async (value: object) => { (window as any).fixtureShare = value; } }));
  await login(page); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  const post = page.getByTestId('community-post-' + ownPost);
  await post.getByRole('button', { name: 'Share post', exact: true }).click();
  await page.getByRole('button', { name: 'Share outside the app', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).fixtureShare?.text)).toContain('https://beanmora-mobile.expo.app/post/' + ownPost);
  await post.getByRole('button', { name: 'Share post', exact: true }).click(); await page.getByRole('button', { name: 'Share in a private message', exact: true }).click();
  await page.getByRole('button', { name: 'Coffee Friend @friend', exact: true }).click();
  expect(f.messageWrites).toHaveLength(0);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open shared post', exact: true })).toBeVisible();
  expect(f.messageWrites[0]).toMatchObject({ kind: 'post', post_id: ownPost, body: null });
  await page.getByRole('button', { name: 'Open shared post', exact: true }).click(); await expect(post).toBeVisible();
});

test('DM preserves a failed text draft, retries once, restores history and expires displayed messages', async ({ page }, info) => {
  const f = await fixture(page, { expiresSoon: true }); await login(page); await direct(page);
  await expect(page.getByText('Short-lived test message', { exact: true })).toBeVisible();
  const input = page.getByLabel('Your message', { exact: true }); await input.fill('My brewing question');
  f.failSend(true); await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('draft is kept'); await expect(input).toHaveValue('My brewing question');
  f.failSend(false); await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect.poll(() => f.messageWrites.length).toBe(2); await expect(page.getByTestId('direct-message-' + f.messageWrites[1].id)).toContainText('My brewing question'); expect(f.messageWrites[0].id).toBe(f.messageWrites[1].id); await expect(input).toHaveValue('');
  await page.screenshot({ path: info.outputPath('direct-message-light-phone.png') });
  await expect(page.getByText('Short-lived test message', { exact: true })).toHaveCount(0, { timeout: 14000 });
  await page.reload(); await page.getByRole('button', { name: 'Account', exact: true }).click(); await direct(page); await expect(page.getByText('My brewing question', { exact: true })).toBeVisible();
  f.setAllowed(false); await expect(input).toHaveCount(0, { timeout: 7000 });
  await expect(page.getByText('My brewing question', { exact: true })).toBeVisible();
});

test('settings persist Everyone, accepted Followers or Off and never expose moderation to normal members', async ({ page }) => {
  const f = await fixture(page); await login(page); await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  const social = page.getByTestId('settings-social'), settings = page.getByTestId('settings-direct-audience');
  await settings.getByRole('button', { name: 'Followers', exact: true }).click(); await expect.poll(f.audience).toBe('followers');
  await settings.getByRole('button', { name: 'Off', exact: true }).click(); await expect.poll(f.audience).toBe('off');
  await expect(social.getByRole('button', { name: 'Review coffee stories', exact: true })).toHaveCount(0);
  const story = page.getByTestId('settings-story-audience');
  await expect(story.getByRole('button', { name: 'Everyone', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await story.getByRole('button', { name: 'Followers only', exact: true }).click(); await expect.poll(f.storyAudience).toBe('followers');
  await page.reload(); await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await expect(settings.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(story.getByRole('button', { name: 'Followers only', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await settings.getByRole('button', { name: 'Everyone', exact: true }).click(); await expect.poll(f.audience).toBe('everyone');
});

test('a coffee story publishes immediately and its reviewer author cannot review it', async ({ page }, info) => {
  const f = await fixture(page, { reviewer: true }); await login(page); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  const stories = page.getByTestId('coffee-stories'); await stories.getByRole('button', { name: 'Add my story', exact: true }).click();
  // The composer is a full-screen step: choose first, then edit and publish.
  const composer = page.getByTestId('story-composer');
  await expect(composer.getByRole('button', { name: 'Publish story', exact: true })).toHaveCount(0);
  await pickPhoto(page, () => composer.getByRole('button', { name: 'Photo', exact: true }).click());
  const send = composer.getByRole('button', { name: 'Publish story', exact: true }); await expect(send).toBeEnabled();
  await expect(composer.getByRole('checkbox')).toHaveCount(0);
  await expect(composer.getByRole('radiogroup', { name: 'Story topic' })).toHaveCount(0);
  await composer.getByLabel('Story caption', { exact: true }).fill('Freshly brewed coffee');
  // Text placed on the photo is stored as an overlay, not burned into the image.
  await composer.getByRole('button', { name: 'Add text', exact: true }).click();
  await composer.getByLabel('Story text', { exact: true }).fill('First cup');
  await composer.getByTestId('story-text-panel').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(composer.getByTestId('story-overlays')).toContainText('First cup');
  await send.click();
  await expect.poll(() => f.stories[0]?.category).toBe('coffee');
  expect(f.stories[0].overlays).toMatchObject({ v: 1, items: [{ kind: 'text', text: 'First cup', plate: true }] });
  await expect(composer).toHaveCount(0);
  await expect(stories).toContainText('published for 24 hours'); await expect(stories).not.toContainText('Pending'); expect(f.stories[0].status).toBe('approved');
  await stories.getByRole('button', { name: 'Story by Coffee Owner', exact: true }).click();
  await expect(page.getByTestId('story-viewer').getByRole('img', { name: 'Freshly brewed coffee', exact: true })).toBeVisible();
  await expect(page.getByTestId('story-viewer').getByTestId('story-overlays')).toContainText('First cup');
  await page.getByRole('button', { name: 'Close story', exact: true }).click();
  f.reports.push({ target_type: 'story', target_id: f.stories[0].id, status: 'open' });
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await page.getByRole('button', { name: 'Review coffee stories', exact: true }).click();
  await expect(page.getByTestId('settings-social').getByText('No results', { exact: true })).toBeVisible();
  await expect(page.getByTestId('story-review-' + f.stories[0].id)).toHaveCount(0);
  expect(f.stories[0].reviewed_at).toBeNull();
  expect(f.reports[0].status).toBe('open');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Account', exact: true }).click(); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await stories.getByRole('button', { name: 'Story by Coffee Owner', exact: true }).click(); await expect(page.getByTestId('story-viewer').getByRole('img', { name: 'Freshly brewed coffee', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('coffee-story-light-phone.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Delete story', exact: true }).click(); await page.getByRole('button', { name: 'Confirm delete story', exact: true }).click(); await expect.poll(() => f.stories.length).toBe(0);
});

test('reviewer enters a reason only when rejecting another author’s selected story', async ({ page }) => {
  const f = await fixture(page, { reviewer: true });
  for (const id of [ownPost, legacyPost, privatePost]) {
    const author = id === ownPost ? uid : other;
    f.stories.push({ id, user_id: author, media_type: 'image', media_path: author + '/' + id + '.png',
      status: 'approved', caption: id, created_at: date(), expires_at: tomorrow(), reviewed_at: null });
  }
  await login(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await page.getByRole('button', { name: 'Review coffee stories', exact: true }).click();
  const first = page.getByTestId('story-review-' + legacyPost);
  const second = page.getByTestId('story-review-' + privatePost);
  const reason = 'Reason for confirmed violation';
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await expect(page.getByTestId('story-review-' + ownPost)).toHaveCount(0);
  await expect(page.getByLabel(reason, { exact: true })).toHaveCount(0);
  await first.getByRole('button', { name: 'Reject: off-topic', exact: true }).click();
  await expect(first.getByRole('button', { name: 'Confirm', exact: true })).toBeDisabled();
  await first.getByLabel(reason, { exact: true }).fill('Draft for first story');
  await second.getByRole('button', { name: 'Reject: off-topic', exact: true }).click();
  await expect(second.getByLabel(reason, { exact: true })).toHaveValue('');
  await second.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByLabel(reason, { exact: true })).toHaveCount(0);
  await first.getByRole('button', { name: 'Approve story', exact: true }).click();
  await expect(first).toHaveCount(0);
  expect(f.stories[1].review_reason).toBe('');
  await second.getByRole('button', { name: 'Reject: off-topic', exact: true }).click();
  await second.getByLabel(reason, { exact: true }).fill('Synthetic off-topic story');
  await second.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(second).toHaveCount(0);
  expect(f.stories[2]).toMatchObject({ status: 'rejected', review_reason: 'Synthetic off-topic story' });
  expect(f.stories[0].reviewed_at).toBeNull();
});

test('fullscreen story video autoplays, pauses, resumes and advances when the clip ends', async ({ page }) => {
  await fixture(page); await login(page); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  const rail = page.getByTestId('coffee-stories');
  await rail.getByRole('button', { name: 'Add my story', exact: true }).click();
  const composer = page.getByTestId('story-composer');
  const chooser = page.waitForEvent('filechooser');
  await composer.getByRole('button', { name: 'Video', exact: true }).click();
  await (await chooser).setFiles('e2e/fixtures/story-test-video.webm');
  // The author can publish without sound; left on here, so the viewer starts audible.
  await composer.getByRole('button', { name: 'Video with sound', exact: true }).click();
  await composer.getByRole('button', { name: 'Video without sound', exact: true }).click();
  await expect(composer.getByRole('button', { name: 'Video with sound', exact: true })).toBeVisible();
  await composer.getByRole('button', { name: 'Publish story', exact: true }).click();
  await rail.getByRole('button', { name: 'Story by Coffee Owner', exact: true }).click();
  const viewer = page.getByTestId('story-viewer'), video = viewer.locator('video');
  await expect.poll(() => video.evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  expect(await video.evaluate(v => (v as HTMLVideoElement).muted)).toBe(false);
  await viewer.getByRole('button', { name: 'Mute sound', exact: true }).click();
  await expect.poll(() => video.evaluate(v => (v as HTMLVideoElement).muted)).toBe(true);
  await viewer.getByRole('button', { name: 'Turn sound on', exact: true }).click();
  await expect.poll(() => video.evaluate(v => (v as HTMLVideoElement).muted)).toBe(false);
  await viewer.getByRole('button', { name: 'Pause story', exact: true }).click();
  await expect.poll(() => video.evaluate(v => (v as HTMLVideoElement).paused)).toBe(true);
  const pausedAt = await video.evaluate(v => (v as HTMLVideoElement).currentTime);
  await viewer.getByRole('button', { name: 'Play story', exact: true }).click();
  await expect.poll(() => video.evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(pausedAt);
  await expect(viewer).toHaveCount(0, { timeout: 12000 });
});

test('community moderation preserves a failed report, confirms recovery, and keeps blocked content hidden after reload', async ({ page }) => {
  const f = await fixture(page); await login(page);
  await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  const post = page.getByTestId('community-post-88888888-8888-4888-8888-888888888888');
  await post.getByRole('button', { name: 'Post options', exact: true }).click();
  const modal = page.getByTestId('community-moderation');
  await modal.getByRole('button', { name: 'Report content', exact: true }).click();
  await expect(modal.getByRole('button', { name: 'Send report', exact: true })).toBeDisabled();
  await modal.getByLabel('Report reason', { exact: true }).fill('Controlled QA report, no real member accusation.');
  f.failReport(true);
  await modal.getByRole('button', { name: 'Send report', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('Action was not confirmed');
  await expect(modal.getByLabel('Report reason', { exact: true })).toHaveValue('Controlled QA report, no real member accusation.');
  expect(f.reports).toHaveLength(0);
  f.failReport(false); f.loseReportResponse(true);
  await modal.getByRole('button', { name: 'Send report', exact: true }).click();
  await expect(modal).toHaveCount(0);
  expect(f.reports).toHaveLength(1);
  expect(f.reportWrites[0].id).toBe(f.reportWrites[1].id);
  expect(f.reports[0]).toMatchObject({ reporter_id: uid, target_type: 'post', target_id: '88888888-8888-4888-8888-888888888888', reason: 'other' });
  await post.getByRole('button', { name: 'Post options', exact: true }).click();
  await modal.getByRole('button', { name: 'Block member', exact: true }).click();
  await expect(post).toBeVisible();
  await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(post).toBeVisible();
  await post.getByRole('button', { name: 'Post options', exact: true }).click();
  await modal.getByRole('button', { name: 'Block member', exact: true }).click();
  await modal.getByRole('button', { name: 'Confirm block', exact: true }).click();
  await expect(modal).toHaveCount(0); await expect(post).toHaveCount(0);
  await expect(page.getByTestId('community-post-' + ownPost)).toBeVisible();
  await page.reload(); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await expect(page.getByTestId('community-post-' + ownPost)).toBeVisible();
  await expect(post).toHaveCount(0);
});

test('Arabic community comment reporting keeps the comment target separate from its post', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const f = await fixture(page); await login(page); await setLanguage(page, 'ar');
  await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  const post = page.getByTestId('community-post-' + ownPost);
  await post.getByRole('button', { name: 'التعليقات', exact: true }).click();
  await post.getByRole('button', { name: 'خيارات التعليق', exact: true }).click();
  const modal = page.getByTestId('community-moderation');
  await modal.getByRole('button', { name: 'الإبلاغ عن المحتوى', exact: true }).click();
  await modal.getByLabel('سبب البلاغ', { exact: true }).fill('بلاغ اختبار مضبوط على تعليق تجريبي.');
  await modal.getByRole('button', { name: 'إرسال البلاغ', exact: true }).click();
  await expect(modal).toHaveCount(0);
  expect(f.reports).toHaveLength(1);
  expect(f.reports[0]).toMatchObject({ reporter_id: uid, target_type: 'comment', target_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
});

test('guest community moderation requires sign-in and makes no report write', async ({ page }) => {
  const f = await fixture(page); await page.goto('/'); await setLanguage(page, 'en');
  await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await page.getByTestId('community-post-88888888-8888-4888-8888-888888888888').getByRole('button', { name: 'Post options', exact: true }).click();
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  expect(f.reportWrites).toHaveLength(0);
});

test.describe('actual browser voice recording', () => {

  test('voice has an explicit send, auto-stops, and sends server-measured duration', async ({ page }) => {
    const f = await fixture(page); await login(page); await direct(page);
    await page.clock.install();
    await page.getByRole('button', { name: 'Record voice', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Stop recording', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeDisabled();
    await page.waitForTimeout(1200); await page.clock.fastForward(60000);
    await expect(page.getByRole('button', { name: 'Discard recording', exact: true })).toBeVisible(); expect(f.messageWrites).toHaveLength(0);
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect.poll(() => f.messageWrites.length).toBe(1); expect(f.messageWrites[0].kind).toBe('audio'); expect(f.messageWrites[0].duration_seconds).toBeLessThan(60);
    await expect(page.getByRole('button', { name: 'Discard recording', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Play voice', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Pause voice', exact: true })).toBeVisible();
    expect(f.uploads.find(u => u.bucket === 'direct-audio')!.path).toMatch(new RegExp('^' + uid + '/' + thread + '/.*\\.webm$'));
  });
});


test('a photo the coffee check refuses is not published and the member is told why', async ({ page }) => {
  const f = await fixture(page); await login(page); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await page.getByRole('button', { name: 'Open experience composer', exact: true }).click();
  const editor = page.getByTestId('community-composer');
  await pickPhoto(page, () => editor.getByRole('button', { name: 'Photo', exact: true }).click());
  f.rejectMedia(true); await editor.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText('BeanMora is for coffee only');
  await expect(editor.getByRole('alert')).toContainText('The photo does not show coffee.');
  expect(f.postWrites).toHaveLength(0);
  await expect(editor.getByRole('img', { name: 'Post media', exact: true })).toHaveCount(0);
});

test('video posts use a working media player and retain the uploaded WebM after navigation', async ({ page }) => {
  const f = await fixture(page); await login(page); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await page.getByRole('button', { name: 'Open experience composer', exact: true }).click();
  const editor = page.getByTestId('community-composer'), chooser = page.waitForEvent('filechooser');
  await editor.getByRole('button', { name: 'Video', exact: true }).click(); await (await chooser).setFiles('e2e/fixtures/social-test-video.webm');
  await expect(editor.locator('video')).toHaveCount(1);
  await expect.poll(() => editor.locator('video').evaluate(el => (el as HTMLVideoElement).duration)).toBeGreaterThan(0);
  await editor.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(editor).toHaveCount(0);
  const value = f.postWrites.at(-1)!, published = page.getByTestId('community-post-' + value.p_id);
  expect(value.p_media_type).toBe('video'); await expect(published).toContainText('Video');
  // The video was checked for coffee from three JPEG frames taken from it.
  expect(f.mediaChecks.at(-1)).toMatchObject({ bucket: 'post-media', path: value.p_media_path });
  expect(f.mediaChecks.at(-1)!.frames).toHaveLength(3);
  for (const frame of f.mediaChecks.at(-1)!.frames) expect([...f.uploads.find(u => u.path === frame)!.bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  await expect.poll(() => published.locator('video').evaluate(el => (el as HTMLVideoElement).duration)).toBeGreaterThan(0);
  await published.locator('video').evaluate(el => (el as HTMLVideoElement).play());
  await expect.poll(() => published.locator('video').evaluate(el => (el as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
});

test('own post pagination reaches the complete history and does not include other authors', async ({ page }) => {
  const f = await fixture(page);
  for (let n = 1; n <= 71; n++) f.posts.push({ ...f.posts[0], id: 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0'), body: 'Historic coffee post ' + n });
  await login(page); await page.getByTestId('profile-sections').getByRole('button', { name: 'Posts', exact: true }).click();
  await page.getByRole('tab', { name: 'List view', exact: true }).click();
  await expect(page.getByText('My private coffee note', { exact: true })).toBeVisible();
  await expect(page.getByText('Historic coffee post 71', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Older posts', exact: true }).click();
  await expect(page.getByText('Historic coffee post 71', { exact: true })).toBeVisible();
  await expect(page.getByText('A friend’s coffee topic', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Older posts', exact: true })).toHaveCount(0);
});

test('Arabic private messages remain legible and fit a narrow dark screen', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 950 }); const f = await fixture(page); await login(page); await setLanguage(page, 'ar');
  await page.getByRole('button', { name: 'الإعدادات', exact: true }).first().click();
  await page.getByRole('button', { name: 'ليلي', exact: true }).click(); await page.getByRole('button', { name: 'تم', exact: true }).click();
  await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'رسائلي', exact: true }).click();
  await expect(page.getByLabel('ابحث عن شخص', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('direct-list-dark-arabic-phone.png') });
  await page.getByRole('button', { name: 'Coffee Friend @friend', exact: true }).click();
  await page.getByLabel('رسالتك', { exact: true }).fill('شلون كانت نتيجة الطحن مع هالبن؟'); await page.getByRole('button', { name: 'إرسال الرسالة', exact: true }).click();
  await expect.poll(() => f.messageWrites.length).toBe(1); await expect(page.getByTestId('direct-message-' + f.messageWrites[0].id)).toContainText('شلون');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('direct-message-dark-arabic-phone.png') });
});


test('MP4 uploads remain available even when a browser lacks the H264 decoder', async ({ page }) => {
  const f = await fixture(page); await login(page); await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await page.getByRole('button', { name: 'Open experience composer', exact: true }).click(); const editor = page.getByTestId('community-composer');
  const chooser = page.waitForEvent('filechooser'); await editor.getByRole('button', { name: 'Video', exact: true }).click(); await (await chooser).setFiles('e2e/fixtures/social-test-video.mp4');
  const supported = await editor.locator('video').evaluate(v => Boolean((v as HTMLVideoElement).canPlayType('video/mp4; codecs="avc1.42E01E"')));
  if (supported) await expect.poll(() => editor.locator('video').evaluate(v => (v as HTMLVideoElement).duration)).toBeGreaterThan(0);
  else await expect(editor.getByRole('alert')).toContainText('could not be played on this device');
  await editor.getByRole('button', { name: 'Publish', exact: true }).click();
  if (!supported) {
    // Without frames the coffee check cannot run, so nothing is published.
    await expect(editor.getByRole('alert').filter({ hasText: 'could not be checked on this device' })).toBeVisible(); expect(f.postWrites).toHaveLength(0); return;
  }
  await expect(editor).toHaveCount(0);
  expect(f.postWrites.at(-1)!.p_media_path).toMatch(/\.mp4$/); expect(f.postWrites.at(-1)!.p_media_type).toBe('video');
});


test('DM editing keeps original expiry, failed changes keep drafts, deletion and blocking need confirmation', async ({ page }) => {
  const f = await fixture(page); await login(page); await direct(page);
  await page.getByLabel('Your message', { exact: true }).fill('Original message');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect.poll(() => f.messages.length).toBe(1);
  const id = String(f.messages[0].id), expiry = f.messages[0].expires_at;
  const row = page.getByTestId('direct-message-' + id);
  await row.getByRole('button', { name: 'Message options', exact: true }).click();
  await page.getByRole('button', { name: 'Edit message', exact: true }).click();
  await page.getByLabel('Edit message text', { exact: true }).fill('Edited brewing message');
  f.failSend(true); await page.getByRole('button', { name: 'Save message changes', exact: true }).click();
  await expect(page.getByTestId('message-editor').getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Edit message text', { exact: true })).toHaveValue('Edited brewing message');
  f.failSend(false); await page.getByRole('button', { name: 'Save message changes', exact: true }).click();
  await expect(row).toContainText('Edited brewing message'); await expect(row).toContainText('Edited');
  expect(f.messages[0].expires_at).toBe(expiry);
  await row.getByRole('button', { name: 'Message options', exact: true }).click();
  await page.getByRole('button', { name: 'Delete message', exact: true }).click();
  await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(f.messages).toHaveLength(1);
  await row.getByRole('button', { name: 'Message options', exact: true }).click();
  await page.getByRole('button', { name: 'Delete message', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm delete message', exact: true }).click();
  await expect(row).toHaveCount(0); expect(f.messages).toHaveLength(0);
  await page.getByRole('button', { name: 'Member options', exact: true }).click();
  await page.getByRole('button', { name: 'Block this member', exact: true }).click();
  f.failSend(true);
  await page.getByRole('button', { name: 'Confirm block', exact: true }).click();
  await expect(page.getByTestId('confirm-dialog').getByRole('alert')).toBeVisible();
  f.failSend(false);
  await page.getByRole('button', { name: 'Confirm block', exact: true }).click();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(page.getByLabel('Your message', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Messages are closed or available only to this account’s followers.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Member options', exact: true }).click();
  await page.getByRole('button', { name: 'Block this member', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm block', exact: true }).click();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
});

test('all profile sections stay visible and the message entry is an icon above the profile', async ({ page }, info) => {
  await page.setViewportSize({ width: 1536, height: 1009 }); await fixture(page); await login(page); await setLanguage(page, 'ar');
  const primary = page.getByTestId('profile-sections');
  for (const name of ['المعدات', 'البن', 'الوصفات', 'منشوراتي', 'الوصفات المفضلة', 'التعليقات']) await expect(primary.getByRole('button', { name, exact: true })).toBeVisible();
  await expect(primary.getByRole('button')).toHaveCount(6);
  // The photo gallery duplicated posts and was removed; it must not come back as a section.
  await expect(primary.getByRole('button', { name: 'الاستخلاص وركن القهوة', exact: true })).toHaveCount(0);
  await expect(primary.getByRole('button', { name: 'المزيد من أقسام الحساب', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('profile-extra-sections')).toHaveCount(0);
  await primary.getByRole('button', { name: 'التعليقات', exact: true }).click();
  await expect(primary.getByRole('button', { name: 'التعليقات', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
  const inbox = page.getByRole('button', { name: 'رسائلي', exact: true }); await expect(inbox).toBeVisible();
  expect(await inbox.innerText()).toBe('');
  await page.screenshot({ path: info.outputPath('compact-account-arabic-tablet.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'المزيد', exact: true }).click();
  const menu = page.getByTestId('quick-library-menu'); await expect(menu).toBeVisible();
  expect((await menu.boundingBox())!.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('compact-shortcuts-arabic-tablet.png'), animations: 'disabled' });
});


test('Arabic text stories publish with a visible caption on a short screen', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const f = await fixture(page); await login(page); await setLanguage(page, 'ar');
  await page.getByRole('button', { name: 'BeanMora', exact: true }).click();
  await page.getByRole('button', { name: 'إضافة قصتي', exact: true }).click();
  const editor = page.getByTestId('story-composer');
  await expect(editor.getByRole('checkbox')).toHaveCount(0);
  for (const label of ['نص', 'صورة', 'فيديو', 'تصوير الآن', 'تصوير فيديو']) {
    const button = editor.getByTestId('story-actions').getByRole('button', { name: label, exact: true });
    const box = await button.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  }
  await editor.screenshot({ path: info.outputPath('story-composer-ar-light.png') });
  // A text story: colour background, no photo. Publishing waits for the text.
  await editor.getByRole('button', { name: 'نص', exact: true }).click();
  await editor.getByLabel('نص القصة', { exact: true }).fill('قهوة الصباح');
  await editor.getByTestId('story-text-panel').getByRole('button', { name: 'تم', exact: true }).click();
  await expect(editor.getByText('موضوع القصة', { exact: true })).toHaveCount(0);
  await expect(editor.getByRole('radio')).toHaveCount(0);
  const caption = editor.getByLabel('وصف القصة', { exact: true });
  await caption.focus();
  // Model the remaining viewport of a small phone while its keyboard is up.
  await page.setViewportSize({ width: 320, height: 360 });
  await expect(caption).toBeInViewport({ ratio: 1 });
  await expect(caption).toBeFocused();
  await caption.fill('أول فنجان اليوم\nقهوة عربية');
  await page.setViewportSize({ width: 320, height: 844 });
  await editor.screenshot({ path: info.outputPath('story-editor-ar-light.png') });
  await editor.getByRole('button', { name: 'نشر القصة', exact: true }).click();
  await expect.poll(() => f.stories[0]?.category).toBe('coffee');
  expect(f.stories[0].caption).toBe('أول فنجان اليوم\nقهوة عربية');
  expect(f.stories[0]).toMatchObject({ media_type: 'image', overlays: { v: 1, bg: '#167B7F', items: [{ kind: 'text', text: 'قهوة الصباح' }] } });
  await expect(editor).toHaveCount(0);
  await page.getByRole('button', { name: 'الإعدادات', exact: true }).first().click();
  await page.getByRole('button', { name: 'ليلي', exact: true }).click();
  await page.getByRole('button', { name: 'تم', exact: true }).click();
  await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
  await page.getByTestId('coffee-stories').getByRole('button', { name: 'قصة Coffee Owner', exact: true }).click();
  const viewer = page.getByTestId('story-viewer');
  await expect(viewer.getByTestId('story-text-background')).toBeVisible();
  await expect(viewer.getByTestId('story-overlays')).toContainText('قهوة الصباح');
  await viewer.screenshot({ path: info.outputPath('story-text-viewer-ar-dark.png') });
});

test('a member with a live story shows a ring in the chat; pressing the photo plays the story', async ({ page }) => {
  const f = await fixture(page);
  f.stories.push({ id: 'abababab-abab-4bab-8bab-abababababab', user_id: other, media_path: other + '/story.png', media_type: 'image', category: 'coffee', caption: 'Friend morning pour', status: 'approved', created_at: date(), expires_at: tomorrow(), review_reason: null, reviewed_at: null });
  await login(page); await direct(page);
  await page.getByRole('button', { name: 'Story by Coffee Friend', exact: true }).first().click();
  await expect(page.getByTestId('story-viewer')).toBeVisible();
  await expect(page.getByTestId('story-viewer')).toContainText('Coffee Friend');
});

test('own profile shows what is missing and adds equipment in one tap from a sheet', async ({ page }) => {
  await fixture(page);
  const grinder = { id: '44444444-4444-4444-8444-000000000001', name: 'Comandante C40', category: 'grinder', brand: { name: 'Comandante' }, requires_review: false, specifications: {} };
  const inserts: Record<string, unknown>[] = [];
  await page.route('https://mobilefixture.supabase.co/rest/v1/equipment_models*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify([grinder]) }));
  await page.route('https://mobilefixture.supabase.co/rest/v1/user_equipment*', r => {
    if (r.request().method() === 'POST') { inserts.push(r.request().postDataJSON()); return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); }
    return r.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await page.route('https://mobilefixture.supabase.co/rest/v1/user_bean_inventory*', r => r.fulfill({ contentType: 'application/json', body: '[]' }));
  await login(page);
  const setup = page.getByTestId('profile-setup');
  await expect(setup).toContainText('0 of 2');
  await setup.getByRole('button', { name: 'Add Your grinder and gear', exact: true }).click();
  const sheet = page.getByTestId('quick-add-sheet');
  await expect(sheet.getByLabel('Search by name', { exact: true })).toHaveAttribute('placeholder', 'Type the equipment name…');
  await sheet.getByLabel('Search by name', { exact: true }).fill('comandante');
  await sheet.getByRole('button', { name: 'Add: Comandante C40', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'Added: Comandante C40', exact: true })).toBeVisible();
  expect(inserts[0]).toMatchObject({ equipment_model_id: grinder.id, category: 'grinder', is_default: false });
  await sheet.getByRole('tab', { name: 'Coffee', exact: true }).click();
  await expect(sheet.getByLabel('Search by name', { exact: true })).toHaveValue('');
});

test('phone bell routes private messages and both kinds of post activity and clears unread badges', async ({ page }) => {
  const f = await fixture(page);
  f.messages.push({ id: galleryId, conversation_id: thread, sender_id: other, kind: 'text',
    body: 'A private coffee question', created_at: date(), expires_at: tomorrow() });
  const items = ['direct_message', 'comment', 'reply'].map((type, index) => ({
    id: [legacyPost, privatePost, galleryId][index], type, is_read: false, actor_id: other,
    entity_type: index ? 'post' : 'conversation', entity_id: index ? ownPost : thread, created_at: date(),
  }));
  await page.route('https://mobilefixture.supabase.co/rest/v1/**', async r => {
    const req = r.request(), url = new URL(req.url());
    if (url.pathname.endsWith('/unread_activity_counts')) {
      const unread = items.filter(row => !row.is_read);
      return r.fulfill({ json: { total: unread.length, messages: unread.filter(n => n.type === 'direct_message').length } });
    }
    if (url.pathname.endsWith('/direct_conversations') && url.searchParams.get('id') === 'eq.' + thread)
      return r.fulfill({ json: { id: thread, user_a: uid, user_b: other } });
    if (!url.pathname.endsWith('/notifications')) return r.fallback();
    expect(url.searchParams.get('user_id')).toBe('eq.' + uid);
    if (req.method() === 'GET') return r.fulfill({ json: items });
    expect(req.method()).toBe('PATCH');
    expect(req.postDataJSON()).toEqual({ is_read: true });
    for (const item of items) {
      if (url.searchParams.get('id')?.includes(item.id) || url.searchParams.get('entity_id') === 'eq.' + item.entity_id)
        item.is_read = true;
    }
    return r.fulfill({ status: 204 });
  });
  await login(page);
  const bell = page.getByRole('button', { name: 'Notifications', exact: true });
  await expect(bell).toBeInViewport();
  await expect(page.getByTestId('bell-unread')).toHaveText('3');
  await expect(page.getByTestId('inbox-unread')).toHaveText('1');
  await bell.click();
  await expect(page.getByText('A private coffee question', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /@friend .*Sent you a private message/ }).click();
  await expect(page.getByText('A private coffee question', { exact: true })).toBeVisible();
  await expect(page.getByTestId('inbox-unread')).toHaveCount(0);
  await expect(page.getByTestId('bell-unread')).toHaveText('2');
  for (const label of [/@friend .*Commented on your post/, /@friend .*Replied to your comment/]) {
    await bell.click();
    await page.getByRole('button', { name: label }).click();
    await expect(page.getByTestId('post-comments-' + ownPost)).toContainText('A test coffee comment');
  }
  await expect(page.getByTestId('bell-unread')).toHaveCount(0);
  expect(items.every(n => n.is_read)).toBe(true);
});
