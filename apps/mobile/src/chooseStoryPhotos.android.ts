import { launchImageLibraryAsync } from 'expo-image-picker';
import type { SocialMedia } from './core/community-social';
import { prepareStoryPhoto } from './storyPhoto';

export async function chooseStoryPhotos(limit: number): Promise<SocialMedia[]> {
  const result = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 1,
  });
  if (result.canceled) return [];

  // Some fallback pickers do not enforce the native selection limit.
  if (result.assets.length > limit) throw new Error('STORY_SELECTION_LIMIT');
  const photos: SocialMedia[] = [];
  for (const asset of result.assets) {
    photos.push(await prepareStoryPhoto(asset.uri, asset.width, asset.height));
  }
  return photos;
}
