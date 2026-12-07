import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const KEY = 'beanmora-recent-searches';
const MAX = 8;

/** Adds a search to the front of the list, without duplicates (case-insensitive). */
export function withRecentSearch(list: readonly string[], text: string, max = MAX): string[] {
  const value = text.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!value) return [...list];
  const key = value.toLocaleLowerCase();
  return [value, ...list.filter(item => item.toLocaleLowerCase() !== key)].slice(0, max);
}

/** The searches typed on this device, newest first. Kept on the device only. */
export function useRecentSearches() {
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(KEY).then(raw => {
      let parsed: unknown = [];
      try { parsed = raw ? JSON.parse(raw) : []; } catch { /* ignore a damaged list */ }
      if (live && Array.isArray(parsed)) setItems(parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX));
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  // Always start from what is stored, so a search made before the list loaded is not lost.
  const store = useCallback((update: (list: string[]) => string[]) => {
    void AsyncStorage.getItem(KEY).catch(() => null).then(raw => {
      let stored: string[] = [];
      try { const parsed: unknown = raw ? JSON.parse(raw) : []; if (Array.isArray(parsed)) stored = parsed.filter((x): x is string => typeof x === 'string'); } catch { /* start fresh */ }
      const next = update(stored);
      setItems(next);
      return AsyncStorage.setItem(KEY, JSON.stringify(next));
    }).catch(() => {});
  }, []);
  return {
    items,
    add: useCallback((text: string) => store(list => withRecentSearch(list, text)), [store]),
    remove: useCallback((text: string) => store(list => list.filter(item => item !== text)), [store]),
    clear: useCallback(() => store(() => []), [store]),
  };
}
