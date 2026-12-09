// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { isXBloomRecipeUrl, resolveXBloomRecipe } from '../../apps/mobile/src/xbloomRecipeUrl';
import { shareBody, shareToXBloom, XBloomShareError } from '../../apps/mobile/src/xbloomShare';
import { parseShareRecipe } from '../../supabase/functions/xbloom-share/cloud';
import type { GeneratedXBloom } from '../../apps/mobile/src/xbloomGenerator';

import { withReviewedXBloomTemperatures } from '../../apps/mobile/src/reviewedXBloomTemperatures';
import review from '../../apps/mobile/src/reviewedXBloomTemperatures.json';
import type { RecipeItem } from '../../apps/mobile/src/data';

const recipe = { model: 'Studio', cup: 'Omni', serving: 'hot', dose: 15, water: 240, ratio: 16, grind: 57, temperature: 92,
  pours: [{ volume: 45, temperature: 92, flow_rate: null, pause_seconds: 40, pattern_code: 2 }, { volume: 195, temperature: null, flow_rate: 3, pause_seconds: null, pattern_code: null }] } as unknown as GeneratedXBloom;
const options = (response: () => Response) => ({ url: 'https://abc.supabase.co', publicKey: 'public-fixture', accessToken: 'token-fixture', fetcher: vi.fn(async () => response()) as never });
const LINK = 'https://share-h5.xbloom.com/?id=rN3687QQ5UyIyI5Xps9apg%3D%3D';
const reason = async (run: Promise<unknown>) => run.then(() => 'ok', e => e instanceof XBloomShareError ? e.reason : 'other');

it('builds a body the server accepts, filling gaps without inventing pours', () => {
  const parsed = parseShareRecipe(shareBody(recipe, '  Guji Hambela  ', 120).recipe);
  expect(parsed).toMatchObject({ model: 'Studio', dose: 15, grind: 57, rpm: 120, ratio: 16, name: 'Guji Hambela' });
  expect(parsed.pours[1]).toMatchObject({ volume: 195, temperature: 92, flow_rate: 3 });
  expect(shareBody(recipe, 'x', 500).recipe).not.toHaveProperty('rpm');
});
it('returns only an xBloom share link and maps failures', async () => {
  expect(await shareToXBloom(options(() => new Response(JSON.stringify({ status: 'ok', link: LINK }))), recipe, 'Guji')).toBe(LINK);
  expect(await reason(shareToXBloom(options(() => new Response(JSON.stringify({ link: 'https://evil.example/?id=abcdefgh' }))), recipe, 'x'))).toBe('unavailable');
  expect(await reason(shareToXBloom(options(() => new Response('{"error":"SHARE_DISABLED"}', { status: 503 })), recipe, 'x'))).toBe('disabled');
  expect(await reason(shareToXBloom(options(() => new Response('{}', { status: 429 })), recipe, 'x'))).toBe('rate');
  expect(await reason(shareToXBloom(options(() => new Response('{}', { status: 401 })), recipe, 'x'))).toBe('signin');
  expect(await reason(shareToXBloom(options(() => new Response('{}', { status: 502 })), recipe, 'x'))).toBe('unavailable');
  expect(await reason(shareToXBloom({ ...options(() => new Response('{}')), accessToken: '' }, recipe, 'x'))).toBe('signin');
  expect(await reason(shareToXBloom({ ...options(() => new Response('{}')), fetcher: (async () => { throw new TypeError('offline'); }) as never }, recipe, 'x'))).toBe('network');
});

it('routes only official xBloom recipe shares to the Android app', () => {
  expect(isXBloomRecipeUrl(LINK)).toBe(true);
  expect(isXBloomRecipeUrl('https://share-h5.xbloom.com/recipe?recipeId=isolated')).toBe(true);
  for (const value of [
    'https://share-h5.xbloom.com/', 'https://share-h5.xbloom.com/?id=',
    'https://example.org/?next=https://share-h5.xbloom.com/?id=abc',
    'https://share-h5.xbloom.com.evil.example/?id=abc',
    'https://user@share-h5.xbloom.com/?id=abc',
    'https://share-h5.xbloom.com:8443/?id=abc', 'http://share-h5.xbloom.com/?id=abc',
  ]) expect(isXBloomRecipeUrl(value)).toBe(false);
});

it('looks up the decoded public share ID and returns its own recipe and creator IDs', async () => {
  const request = vi.fn(async () => Response.json({ result: 'success', recipeVo: { tableId: 1606917, creatorId: '182197' } }));
  expect(await resolveXBloomRecipe(review.shareUrl, request)).toEqual({ tableId: '1606917', creatorId: '182197' });
  expect(request).toHaveBeenCalledWith('https://client-api.xbloom.com/RecipeDetail.html', expect.objectContaining({
    credentials: 'omit', method: 'POST', body: JSON.stringify({ tableIdOfRSA: '2jgBejVtsXBfuZTu3TqPOg==', interfaceVersion: 19700101, skey: 'testskey' }),
  }));
  request.mockClear();
  expect(await resolveXBloomRecipe('https://example.org/?id=abcdefgh', request)).toBeNull();
  expect(await resolveXBloomRecipe('https://share-h5.xbloom.com/recipe?recipeId=abcdefgh', request)).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it('leaves the existing fallback available on missing, malformed or unreachable public data', async () => {
  for (const recipeVo of [{}, { tableId: 0, creatorId: 2 }, { tableId: 12, creatorId: '3&region=cn' }]) {
    expect(await resolveXBloomRecipe(LINK, async () => Response.json({ result: 'success', recipeVo }))).toBeNull();
  }
  expect(await resolveXBloomRecipe(LINK, async () => { throw new Error('offline'); })).toBeNull();
});

it('repairs only the verified outdated public pour plan and keeps corrected or adapted recipes intact', () => {
  const original = {
    method: 'xbloom', public: true, sources: [{ url: review.shareUrl, verifiedAt: '2026-10-03T08:51:57Z' }],
    temperature: 95, temperatureMin: 95, temperatureMax: 95,
    sourceBrew: { pours: [50, 95, 95].map(volume => ({ volume, temperature: 95 })) },
  } as unknown as RecipeItem;
  const corrected = withReviewedXBloomTemperatures(original);
  expect(corrected.sourceBrew.pours?.map(p => p.temperature)).toEqual([92, 92, 92]);
  expect([corrected.temperature, corrected.temperatureMin, corrected.temperatureMax]).toEqual([92, 92, 92]);
  expect(original.temperature).toBe(95);
  expect(withReviewedXBloomTemperatures(corrected)).toBe(corrected);
  for (const other of [
    { ...original, public: false }, { ...original, sources: [] },
    { ...original, sourceBrew: { ...original.sourceBrew, adapted: true } },
    { ...original, sources: [{ ...original.sources[0], verifiedAt: '2026-12-10T12:00:00Z' }] },
    { ...original, sourceBrew: { pours: original.sourceBrew.pours!.slice(1) } },
  ]) expect(withReviewedXBloomTemperatures(other)).toBe(other);
});
