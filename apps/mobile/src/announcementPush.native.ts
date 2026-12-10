import { isRunningInExpoGo } from "expo";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type { DevicePushToken, NotificationResponse } from "expo-notifications";
import { publicSupabase } from "./client";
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
    const apply = async (old: string | null, next: string | null) => {
      const { error } = await publicSupabase!.rpc("sync_announcement_device", {
        p_previous: old,
        p_token: next,
        p_platform: Platform.OS,
      });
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

export function watchPush(opened: (id: string) => void, received: () => void) {
  let disposed = false;
  const subscriptions: { remove(): void }[] = [];
  if (publicSupabase && !isRunningInExpoGo())
    void import("expo-notifications")
      .then((n) => {
        if (disposed) return;
        const handle = (response: NotificationResponse | null) => {
          const id =
            response?.notification.request.content.data?.announcementId;
          if (typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)) {
            opened(id);
            n.clearLastNotificationResponse();
          }
        };
        subscriptions.push(
          n.addNotificationResponseReceivedListener(handle),
          n.addNotificationReceivedListener(received),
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
