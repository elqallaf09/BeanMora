/** What a post or story may show: coffee and its world, nothing else. */
export const ALLOWED_CATEGORIES = ['coffee_drink', 'coffee_beans', 'coffee_bag', 'brewing_equipment', 'coffee_machine', 'cafe', 'coffee_table', 'plain_background'] as const;
export type MediaCategory = typeof ALLOWED_CATEGORIES[number] | 'not_coffee' | 'unsafe';
export type MediaVerdict = { allowed: boolean; category: MediaCategory; reason_ar: string; reason_en: string };

export const MEDIA_BUCKETS = ['post-media', 'coffee-stories'] as const;
// The stored post or story file, up to the storage buckets' 50 MB limit.
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
export const MAX_FRAME_BYTES = 2 * 1024 * 1024;
export const HOURLY_LIMIT = 40;

export const mediaInstructions = `You check photos before they are published in BeanMora, a coffee community app.
Allow a photo only when its main subject is one of:
- coffee_drink: a cup, glass or pot of coffee or a coffee-based drink, latte art, espresso, iced coffee.
- coffee_beans: green or roasted coffee beans, ground coffee, coffee cherries or plants.
- coffee_bag: a bag, tin or box of coffee.
- brewing_equipment: drippers, filters, kettles, grinders, scales, French presses, AeroPress, moka pots, cups and tools used to brew coffee.
- coffee_machine: espresso machines, brewers, roasters.
- cafe: a coffee shop inside or outside, its counter, bar, menu board or baristas at work.
- coffee_table: a table, tray, desk or corner set up with coffee.
- plain_background: a plain color or simple gradient with no other content (used behind text stories).
People, hands, food or decor may appear when coffee is clearly the subject.
Refuse with not_coffee when coffee is absent or only incidental (selfies, pets, landscapes, cars, memes, screenshots, ads for unrelated things, documents).
Refuse with unsafe anything sexual, violent, hateful, drug-related or otherwise inappropriate, even with coffee in it.
When several frames of one video are given, judge the video as a whole: allow only if every frame fits the rules.
Write a short reason in Arabic (reason_ar) and English (reason_en) addressed to the person posting.`;

export const mediaSchema = {
  type: 'object', additionalProperties: false, required: ['allowed', 'category', 'reason_ar', 'reason_en'],
  properties: {
    allowed: { type: 'boolean' },
    category: { type: 'string', enum: [...ALLOWED_CATEGORIES, 'not_coffee', 'unsafe'] },
    reason_ar: { type: 'string' }, reason_en: { type: 'string' },
  },
};

const short = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
/** Fails closed: anything other than a clear, allowed category is a refusal. */
export function parseMediaVerdict(value: unknown): MediaVerdict {
  const row = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const category = [...ALLOWED_CATEGORIES, 'not_coffee', 'unsafe'].includes(row.category as string) ? row.category as MediaCategory : 'not_coffee';
  const allowed = row.allowed === true && (ALLOWED_CATEGORIES as readonly string[]).includes(category);
  return { allowed, category: allowed ? category : category === 'unsafe' ? 'unsafe' : 'not_coffee', reason_ar: short(row.reason_ar), reason_en: short(row.reason_en) };
}

/** The image format from its first bytes; only formats the model reads. */
export function imageMime(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
export function isVideo(bytes: Uint8Array) {
  return String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp' || (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3);
}
export function dataUrl(bytes: Uint8Array, mime: string) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(binary)}`;
}
export function validPath(owner: string, path: unknown, ext: RegExp): path is string {
  return typeof path === 'string' && path.length < 300 && path.startsWith(owner + '/') && !path.includes('..') && ext.test(path);
}
