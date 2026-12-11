import { isRunningInExpoGo } from "expo";
import * as SecureStore from "expo-secure-store";
import { randomUUID } from "expo-crypto";
import { Platform } from "react-native";
import type { DevicePushToken, NotificationResponse } from "expo-notifications";
import { publicSupabase, supabase } from "./client";
import appConfig from "../app.json";

export type PushState = "new" | "off" | "on" | "denied" | "unavailable";
const projectId = appConfig.expo.extra.eas.projectId;
const preference = "announcements.opt-in." + projectId;
const tokenKey = "announcements.token." + projectId;
let pending: Promise<unknown> = Promise.resolve();

async function synchronize(
  choice?: "on" | "off",
  devicePushToken?: DevicePushToken,
): Promise<PushState> {
  if (!publicSupabase || isRunningInExpoGo()) return "unavailable";
  if (choice) await SecureStore.setItemAsync(preference, choice);
  const desired = choice ?? (await SecureStore.getItemAsync(preference));
  const previous = await SecureStore.getItemAsync(tokenKey);
  let token: string | null = null;
  let state: PushState = desired ? "off" : "new";
  if (desired === "on") {
    const n = await import("expo-notifications");
    if (Platform.OS === "android") {
      await n.setNotificationChannelAsync("announcements", {
        name: "BeanMora",
        importance: n.AndroidImportance.DEFAULT,
      });
    }
    let permission = await n.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain && choice === "on")
      permission = await n.requestPermissionsAsync();
    state = permission.granted ? "on" : "denied";
    if (permission.granted)
      token = (await n.getExpoPushTokenAsync({ projectId, devicePushToken }))
        .data;
  }
  if (token || previous) {
    // Remember the new token before sending: a server commit can outlive a
    // dropped connection. Keep the previous token through a rotation as well.
    const rotatingKey = tokenKey + ".previous";
    if (previous && token && previous !== token)
      await SecureStore.setItemAsync(rotatingKey, previous);
    if (token && token !== previous)
      await SecureStore.setItemAsync(tokenKey, token);
    const rotating = await SecureStore.getItemAsync(rotatingKey);
    const proofKey = tokenKey + ".proof";
    let proof = await SecureStore.getItemAsync(proofKey);
    if (!proof) {
      proof = randomUUID();
      await SecureStore.setItemAsync(proofKey, proof);
    }
    const apply = async (old: string | null, next: string | null) => {
      const { error } = await publicSupabase!.rpc(
        "sync_announcement_installation",
        {
          p_previous: old,
          p_token: next,
          p_platform: Platform.OS,
          p_proof: proof,
        },
      );
      if (error) throw error;
    };
    await apply(rotating ?? previous, token);
    if (!token && rotating && previous !== rotating)
      await apply(previous, null);
    if (!token) await SecureStore.deleteItemAsync(tokenKey);
    if (rotating) await SecureStore.deleteItemAsync(rotatingKey);
  }
  return state;
}

export function syncPush(
  choice?: "on" | "off",
  devicePushToken?: DevicePushToken,
): Promise<PushState> {
  const run = pending.then(() => synchronize(choice, devicePushToken));
  pending = run.catch(() => {});
  return run;
}

// Return the expected destination to reject races with pairing on a second phone.
export async function pairTestDevice(): Promise<string | null> {
  if (!supabase || (await syncPush()) !== "on") return null;
  const token = await SecureStore.getItemAsync(tokenKey);
  const proof = await SecureStore.getItemAsync(tokenKey + ".proof");
  if (!token || !proof) return null;
  const { error } = await supabase.rpc("pair_announcement_test_device", {
    p_token: token,
    p_proof: proof,
  });
  if (error) throw error;
  return token;
}

/** An admin's phone also receives "a member added a coffee / roastery".
 * The server ignores members who are not admins. */
export async function registerAdminAlerts(): Promise<boolean> {
  if (!supabase) return false;
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session || auth.session.user.is_anonymous) return false;
  const token = await SecureStore.getItemAsync(tokenKey);
  const proof = await SecureStore.getItemAsync(tokenKey + ".proof");
  if (!token || !proof) return false;
  const { data, error } = await supabase.rpc("register_admin_alert_device", { p_token: token, p_proof: proof });
  if (error) throw error;
  return data === true;
}

export function watchPush(opened: (id: string) => void) {
  let disposed = false;
  const subscriptions: { remove(): void }[] = [];
  if (publicSupabase && !isRunningInExpoGo())
    void import("expo-notifications")
      .then((n) => {
        if (disposed) return;
        n.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowBanner: false,
            shouldShowList: false,
            shouldPlaySound: false,
            shouldSetBadge: false,
          }),
        });
        const handle = (response: NotificationResponse | null) => {
          const data = response?.notification.request.content.data;
          if (data?.announcementPreview === true) {
            n.clearLastNotificationResponse();
            return;
          }
          const id = data?.announcementId;
          if (typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)) {
            opened(id);
            n.clearLastNotificationResponse();
          }
        };
        subscriptions.push(
          n.addNotificationResponseReceivedListener(handle),
          n.addPushTokenListener((token) => {
            void syncPush(undefined, token).catch(() => {});
          }),
        );
        handle(n.getLastNotificationResponse());
      })
      .catch(() => {});
  return () => {
    disposed = true;
    subscriptions.forEach((s) => s.remove());
  };
}
