export type PushState = "new" | "off" | "on" | "denied" | "unavailable";
export function setPushLanguage(_locale: string) {}
export async function syncPush(_choice?: "on" | "off", _token?: unknown, _socialOwner?: string): Promise<PushState> {
  return "unavailable";
}
export async function pairTestDevice(): Promise<string | null> {
  return null;
}
export function watchPush(_opened: (id: string) => void, _activity?: (id: string, tapped: boolean) => void) {
  return () => {};
}
