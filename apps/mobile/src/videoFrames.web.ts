/** Three small JPEG frames (start, middle, end) for the coffee check. */
export async function videoFrames(uri: string, durationMs?: number | null): Promise<Uint8Array[]> {
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = uri;
  const wait = (event: 'loadeddata' | 'seeked') => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('MEDIA_FRAMES')), 8000);
    video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
    video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('MEDIA_FRAMES')); }, { once: true });
  });
  await wait('loadeddata');
  const seconds = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : (durationMs ?? 3000) / 1000;
  const scale = Math.min(1, 640 / Math.max(video.videoWidth || 640, video.videoHeight || 640));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((video.videoWidth || 640) * scale));
  canvas.height = Math.max(1, Math.round((video.videoHeight || 360) * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('MEDIA_FRAMES');
  const frames: Uint8Array[] = [];
  for (const share of [0.1, 0.5, 0.9]) {
    const seeked = wait('seeked');
    video.currentTime = seconds * share;
    await seeked;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.7));
    if (!blob) throw new Error('MEDIA_FRAMES');
    frames.push(new Uint8Array(await blob.arrayBuffer()));
  }
  video.removeAttribute('src'); video.load();
  return frames;
}
