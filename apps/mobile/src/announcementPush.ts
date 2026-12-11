export type PushState = "new" | "off" | "on" | "denied" | "unavailable";
export async function syncPush(_choice?: "on" | "off"): Promise<PushState> {
  return "unavailable";
}
export async function pairTestDevice(): Promise<string | null> {
  return null;
}
export function watchPush(_opened: (id: string) => void) {
  return () => {};
}

export async function registerAdminAlerts(): Promise<boolean> {
  return false;
}
