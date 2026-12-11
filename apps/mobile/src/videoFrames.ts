import * as VideoThumbnails from 'expo-video-thumbnails';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/** Three small JPEG frames (start, middle, end) for the coffee check. */
export async function videoFrames(uri: string, durationMs?: number | null): Promise<Uint8Array[]> {
  const total = durationMs && durationMs > 0 ? durationMs : 3000;
  const frames: Uint8Array[] = [];
  for (const share of [0.1, 0.5, 0.9]) {
    const shot = await VideoThumbnails.getThumbnailAsync(uri, { time: Math.round(total * share), quality: 0.8 });
    const resize = shot.width >= shot.height ? { width: Math.min(640, shot.width) } : { height: Math.min(640, shot.height) };
    const small = await manipulateAsync(shot.uri, [{ resize }], { compress: 0.7, format: SaveFormat.JPEG, base64: true });
    if (!small.base64) throw new Error('MEDIA_FRAMES');
    frames.push(Uint8Array.from(atob(small.base64), c => c.charCodeAt(0)));
  }
  return frames;
}
