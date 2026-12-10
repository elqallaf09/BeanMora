import { useEffect, useState } from 'react';
import { contentMediaPath, resolveContentMedia } from './core/content-media';
import { catalogScope, supabase } from './client';

// One signed address per file while it stays valid. Without this, the story
// that was warmed in the background got a second, different address when it
// opened, so the photo downloaded again and the story waited on it.
const signed = new Map<string, { url: string; until: number }>();
const MARGIN = 20_000;
// A different account must never reuse addresses signed for the previous one.
supabase?.auth.onAuthStateChange(event => { if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') signed.clear(); });

export function useContentMedia(value: string | null, expiresAt?: string) {
  const protectedMedia = !!contentMediaPath(value, catalogScope);
  const [resolved, setResolved] = useState<{
    source: string | null;
    url: string | null;
  }>(() => {
    const cached = value ? signed.get(value) : undefined;
    return cached && cached.until - Date.now() > MARGIN ? { source: value, url: cached.url } : { source: null, url: null };
  });
  useEffect(() => {
    if (!protectedMedia || !supabase || !value) return;
    let active = true, timer: ReturnType<typeof setTimeout> | undefined;
    const client = supabase;
    const schedule = (until: number) => { timer = setTimeout(load, Math.max(5_000, until - Date.now() - MARGIN)); };
    function load() {
      const cached = signed.get(value!);
      if (cached && cached.until - Date.now() > MARGIN) {
        if (active) setResolved({ source: value, url: cached.url });
        schedule(cached.until);
        return;
      }
      // A video streams in pieces while it plays, so its address must outlive
      // the playback; a short one expired mid-video and the player gave up.
      const fallback = /\.(?:mp4|mov|m4v|webm)$/i.test(value!) ? 3600 : 300;
      const ttl = expiresAt ? Math.min(3600, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000)) : fallback;
      if (ttl <= 0) { if (active) setResolved({ source: value, url: null }); return; }
      void resolveContentMedia(client, value, catalogScope, ttl)
        .then((url) => {
          const until = Date.now() + ttl * 1000;
          if (url) signed.set(value!, { url, until });
          if (!active) return;
          setResolved({ source: value, url });
          if (url) schedule(until);
        })
        .catch(() => {
          if (active) setResolved({ source: value, url: null });
        });
    }
    load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [value, protectedMedia, expiresAt]);
  return protectedMedia
    ? resolved.source === value
      ? resolved.url
      : null
    : value;
}
