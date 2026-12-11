// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { createMediaCheckHandler, type MediaCheckDeps } from '../../supabase/functions/check-coffee-media/handler';
import { parseMediaVerdict } from '../../supabase/functions/check-coffee-media/media';

const owner = '11111111-1111-4111-8111-111111111111';
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 1, 2]);
const frameId = '22222222-2222-4222-8222-222222222222';

function fixture(files: Record<string, Uint8Array>, verdict: unknown = { allowed: true, category: 'coffee_drink', reason_ar: '', reason_en: '' }, extra: Partial<MediaCheckDeps> = {}) {
  const records: unknown[] = []; const removed: string[] = [];
  const classify = vi.fn(async () => parseMediaVerdict(verdict));
  const deps: MediaCheckDeps = {
    user: async token => token === 'bad' ? null : { id: owner, anonymous: token === 'guest' },
    objectId: async (_b, path) => files[path] ? 'obj-' + path : null,
    download: async (_b, path) => files[path] ?? null,
    recentChecks: async () => 0,
    record: async row => { records.push(row); return true; },
    remove: async (_b, paths) => { removed.push(...paths); },
    classify, ...extra,
  };
  const handle = createMediaCheckHandler(deps);
  const post = (body: unknown, token = 'member') => handle(new Request('https://edge.test', { method: 'POST', body: JSON.stringify(body), headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' } }));
  return { post, records, removed, classify };
}

it('only members can ask, and only about their own post or story files', async () => {
  const f = fixture({ [`${owner}/a.jpg`]: jpeg });
  expect((await f.post({ bucket: 'post-media', path: `${owner}/a.jpg` }, 'guest')).status).toBe(401);
  expect((await f.post({ bucket: 'post-media', path: `${owner}/a.jpg` }, 'bad')).status).toBe(401);
  expect((await f.post({ bucket: 'avatars', path: `${owner}/a.jpg` })).status).toBe(400);
  expect((await f.post({ bucket: 'post-media', path: `someone/a.jpg` })).status).toBe(400);
  expect((await f.post({ bucket: 'post-media', path: `${owner}/../x.jpg` })).status).toBe(400);
  expect(f.classify).not.toHaveBeenCalled();
});

it('allows a coffee photo and records the verdict for that exact object', async () => {
  const f = fixture({ [`${owner}/a.jpg`]: jpeg });
  const res = await f.post({ bucket: 'post-media', path: `${owner}/a.jpg` });
  expect(await res.json()).toEqual({ verdict: 'allowed', category: 'coffee_drink' });
  expect(f.records).toMatchObject([{ objectId: `obj-${owner}/a.jpg`, mediaType: 'image', frames: 0 }]);
  expect(f.removed).toEqual([]);
});

it('refuses anything else, removes the file and fails closed on odd answers', async () => {
  const f = fixture({ [`${owner}/a.jpg`]: jpeg }, { allowed: true, category: 'selfie', reason_ar: 'ليست قهوة', reason_en: 'Not coffee' });
  const body = await (await f.post({ bucket: 'coffee-stories', path: `${owner}/a.jpg` })).json();
  expect(body).toMatchObject({ verdict: 'rejected', category: 'not_coffee' });
  expect(f.removed).toEqual([`${owner}/a.jpg`]);
  expect(parseMediaVerdict({ allowed: true, category: 'unsafe' }).allowed).toBe(false);
  expect(parseMediaVerdict(null).allowed).toBe(false);
});

it('judges a video by its frames and deletes the frames afterwards', async () => {
  const frame = `${owner}/checks/${frameId}-0.jpg`;
  const f = fixture({ [`${owner}/v.mp4`]: mp4, [frame]: jpeg });
  expect((await f.post({ bucket: 'post-media', path: `${owner}/v.mp4` })).status).toBe(400);
  const res = await f.post({ bucket: 'post-media', path: `${owner}/v.mp4`, frames: [frame] });
  expect((await res.json()).verdict).toBe('allowed');
  expect(f.classify).toHaveBeenLastCalledWith([expect.stringMatching(/^data:image\/jpeg;base64,/)]);
  expect(f.removed).toEqual([frame]);
});

it('a check that cannot run never allows publishing', async () => {
  const f = fixture({ [`${owner}/a.jpg`]: jpeg }, undefined, { classify: async () => { throw new Error('down'); } });
  expect((await f.post({ bucket: 'post-media', path: `${owner}/a.jpg` })).status).toBe(503);
  const g = fixture({ [`${owner}/a.jpg`]: jpeg }, undefined, { recentChecks: async () => 40 });
  expect((await g.post({ bucket: 'post-media', path: `${owner}/a.jpg` })).status).toBe(429);
});
