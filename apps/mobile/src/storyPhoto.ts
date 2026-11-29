import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { socialMediaType, type SocialMedia } from './core/community-social';

export async function prepareStoryPhoto(source: string, width: number, height: number): Promise<SocialMedia> {
  const long = Math.max(width, height);
  const resize = long > 1600 ? [{ resize: width >= height ? { width: 1600 } : { height: 1600 } }] : [];
  const result = await manipulateAsync(source, resize, { compress: 0.72, format: SaveFormat.JPEG, base64: true });
  if (!result.base64) throw new Error('MEDIA_FORMAT');
  const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
  return { id: randomUUID(), uri: result.uri, bytes, type: 'image', ...socialMediaType(bytes, 'image') };
}
