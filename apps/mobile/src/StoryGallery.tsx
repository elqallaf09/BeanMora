import type { ReactElement } from 'react';
import type { SocialMedia } from './core/community-social';

/** Android and web use the system picker. Only iOS provides the in-app photo grid. */
export const storyGalleryAvailable = false;
export function StoryGallery(_: {
  header: ReactElement; multiple: boolean; chosen: string[]; busy: boolean;
  onCamera: () => void; onPick: (key: string, load: () => Promise<SocialMedia>) => void;
}): ReactElement | null {
  return null;
}
