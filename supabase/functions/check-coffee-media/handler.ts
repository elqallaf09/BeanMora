import { HOURLY_LIMIT, MAX_FRAME_BYTES, MAX_IMAGE_BYTES, MEDIA_BUCKETS, dataUrl, imageMime, isVideo, validPath, type MediaVerdict } from './media.ts';

export type MediaCheckDeps = {
  user(token: string): Promise<{ id: string; anonymous: boolean } | null>;
  objectId(bucket: string, path: string, owner: string): Promise<string | null>;
  download(bucket: string, path: string): Promise<Uint8Array | null>;
  recentChecks(owner: string): Promise<number | null>;
  record(row: { owner: string; bucket: string; path: string; objectId: string; mediaType: 'image' | 'video'; verdict: MediaVerdict; frames: number }): Promise<boolean>;
  remove(bucket: string, paths: string[]): Promise<void>;
  classify(images: string[]): Promise<MediaVerdict>;
};

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const MEDIA_EXT = /\.(jpe?g|png|webp|mp4|webm)$/i;
const FRAME_EXT = /\/checks\/[0-9a-f-]{36}-[0-2]\.jpg$/i;

/** Checks an uploaded post or story file before it may be published. The
 * database refuses the post unless this exact stored object was allowed. */
export function createMediaCheckHandler(deps: MediaCheckDeps) {
  return async (request: Request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return reply({ error: 'METHOD_NOT_ALLOWED' }, 405);
    const authorization = request.headers.get('authorization') ?? '';
    if (!/^Bearer \S+$/i.test(authorization)) return reply({ error: 'SIGN_IN_REQUIRED' }, 401);
    const user = await deps.user(authorization.slice(7)).catch(() => null);
    if (!user || user.anonymous) return reply({ error: 'SIGN_IN_REQUIRED' }, 401);

    let bucket = '', path = '', frames: string[] = [];
    try {
      const body = await request.json() as { bucket?: unknown; path?: unknown; frames?: unknown };
      if (!MEDIA_BUCKETS.includes(body.bucket as typeof MEDIA_BUCKETS[number])) throw new Error();
      if (!validPath(user.id, body.path, MEDIA_EXT)) throw new Error();
      const list = body.frames === undefined ? [] : body.frames;
      if (!Array.isArray(list) || list.length > 3 || !list.every(f => validPath(user.id, f, FRAME_EXT))) throw new Error();
      bucket = body.bucket as string; path = body.path; frames = list as string[];
    } catch { return reply({ error: 'INVALID_INPUT' }, 400); }

    const cleanup = () => frames.length ? deps.remove(bucket, frames).catch(() => {}) : Promise.resolve();
    try {
      const recent = await deps.recentChecks(user.id);
      if (recent === null) return reply({ error: 'MEDIA_CHECK_UNAVAILABLE' }, 503);
      if (recent >= HOURLY_LIMIT) return reply({ error: 'RATE_LIMITED' }, 429);
      const objectId = await deps.objectId(bucket, path, user.id);
      if (!objectId) return reply({ error: 'MEDIA_FILE' }, 400);
      const bytes = await deps.download(bucket, path);
      if (!bytes || !bytes.length || bytes.length > MAX_IMAGE_BYTES) return reply({ error: 'MEDIA_FILE' }, 400);

      const images: string[] = [];
      let mediaType: 'image' | 'video';
      const mime = imageMime(bytes);
      if (mime) { mediaType = 'image'; images.push(dataUrl(bytes, mime)); }
      else if (isVideo(bytes)) {
        mediaType = 'video';
        // A video is judged from frames the app took from it.
        if (!frames.length) return reply({ error: 'MEDIA_FRAMES' }, 400);
        for (const frame of frames) {
          const data = await deps.download(bucket, frame);
          if (!data || data.length > MAX_FRAME_BYTES || imageMime(data) !== 'image/jpeg') return reply({ error: 'MEDIA_FRAMES' }, 400);
          images.push(dataUrl(data, 'image/jpeg'));
        }
      } else return reply({ error: 'MEDIA_FILE' }, 400);

      let verdict: MediaVerdict;
      try { verdict = await deps.classify(images); } catch { return reply({ error: 'MEDIA_CHECK_UNAVAILABLE' }, 503); }
      const saved = await deps.record({ owner: user.id, bucket, path, objectId, mediaType, verdict, frames: frames.length });
      if (!saved) return reply({ error: 'MEDIA_CHECK_UNAVAILABLE' }, 503);
      if (!verdict.allowed) {
        // A refused file is not kept in the member's storage.
        await deps.remove(bucket, [path]).catch(() => {});
        return reply({ verdict: 'rejected', category: verdict.category, reason_ar: verdict.reason_ar, reason_en: verdict.reason_en });
      }
      return reply({ verdict: 'allowed', category: verdict.category });
    } finally { await cleanup(); }
  };
}
