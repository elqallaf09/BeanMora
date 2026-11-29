import { chooseSocialMedia } from './SocialMedia';

export function chooseStoryPhotos(_limit: number) {
  return chooseSocialMedia('image');
}
