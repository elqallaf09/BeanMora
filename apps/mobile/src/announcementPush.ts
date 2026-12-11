export type PushState = "new" | "off" | "on" | "denied" | "unavailable";
export async function syncPush(_choice?: "on" | "off"): Promise<PushState> {
  return "unavailable";
}
export async function pairTestDevice(): Promise<string | null> {
  return null;
}
export type SocialPush = { kind: "message" } | { kind: "comment"; postId?: string; recipeId?: string };
export function watchPush(_opened: (id: string) => void, _social?: (push: SocialPush) => void) {
  return () => {};
}
