import type { SupabaseClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type GuestViewKind = "profile" | "story";
const KEY = "beanmora-guest-view-key";
let pending: Promise<string> | null = null;

function newKey() {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${hex(4)}-${hex(12)}`;
}
/** A random key kept on this device so one visitor without an account counts
 * once. It carries nothing about the person. */
export function guestKey() {
  pending ??= AsyncStorage.getItem(KEY)
    .catch(() => null)
    .then(async (stored) => {
      if (stored && /^[0-9a-f-]{36}$/.test(stored)) return stored;
      const key = newKey();
      await AsyncStorage.setItem(KEY, key).catch(() => undefined);
      return key;
    });
  return pending;
}
/** Only for visitors without an account; the server checks the page is public. */
export async function recordGuestView(db: SupabaseClient, kind: GuestViewKind, target: string) {
  const { error } = await db.rpc("record_guest_view", { p_kind: kind, p_target: target, p_guest: await guestKey() });
  if (error) throw error;
}
/** The owner's own list: only the time of each visit without an account. */
export async function guestViews(db: SupabaseClient, kind: GuestViewKind, target: string) {
  const { data, error } = await db.rpc("guest_views_for", { p_kind: kind, p_target: target });
  if (error) throw error;
  const rows = (data ?? []) as { viewed_at: string; total: number }[];
  return { times: rows.map((r) => r.viewed_at), count: Number(rows[0]?.total ?? 0) };
}
