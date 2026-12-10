// Web keeps the same public announcement feed. Remote push is native only.
export type PushState = "new" | "off" | "on" | "denied" | "unavailable";
export async function syncPush(_choice?: "on" | "off"): Promise<PushState> {
  return "unavailable";
}
export async function pairTestDevice(): Promise<string | null> {
  return null;
}
export function watchPush(
  _opened: (id: string) => void,
  _received: () => void,
) {
  return () => {};
}
