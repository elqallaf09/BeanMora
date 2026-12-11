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
const ownerKey = tokenKey + ".account";
const socialKey = tokenKey + ".social";
let language = "ar";
export function setPushLanguage(locale: string) { language = locale; }
let pending: Promise<unknown> = Promise.resolve();

async function synchronize(
  choice?: "on" | "off",
  devicePushToken?: DevicePushToken,
  socialOwner?: string,
): Promise<PushState> {
  if (!publicSupabase || isRunningInExpoGo()) return "unavailable";
  const previous = await SecureStore.getItemAsync(tokenKey);
  const rotatingKey = tokenKey + ".previous";
  const priorRotation = await SecureStore.getItemAsync(rotatingKey);
  const proofKey = tokenKey + ".proof";
  let proof = await SecureStore.getItemAsync(proofKey);
  const session = (await supabase?.auth.getSession())?.data.session;
  const account = session && !session.user.is_anonymous ? session.user.id : "guest";
  if (socialOwner && (account === "guest" || account !== socialOwner)) return "unavailable";
  const socialPreference = socialKey + "." + account;
  if (choice) await SecureStore.setItemAsync(socialOwner ? socialPreference : preference, choice);
  const broadcasts = await SecureStore.getItemAsync(preference);
  const social = account !== "guest" ? await SecureStore.getItemAsync(socialPreference) : null;
  const desired = socialOwner ? social : broadcasts;
  const previousAccount = await SecureStore.getItemAsync(ownerKey);
  const apply = async (old: string | null, next: string | null) => {
    const { error } = await publicSupabase!.rpc("sync_announcement_installation", {
      p_previous: old, p_token: next, p_platform: Platform.OS, p_proof: proof,
    });
    if (error) throw error;
  };

  // Unlink the old account and its queued private pushes before requesting an
  // Expo token. Older installs have no account marker and are reconciled once.
  const bound = await SecureStore.getItemAsync(socialKey);
  if (previousAccount !== account || (bound && (bound !== account || social !== "on"))) {
    for (const old of new Set([previous, priorRotation])) {
      if (old) await apply(old, null);
    }
    if (bound) await SecureStore.deleteItemAsync(socialKey);
    await SecureStore.setItemAsync(ownerKey, account);
  }
  let token: string | null = null;
  let state: PushState = desired ? "off" : "new";
  if (broadcasts === "on" || social === "on") {
    const n = await import("expo-notifications");
    if (Platform.OS === "android") {
      if (social === "on") await n.setNotificationChannelAsync("social", {
        name: language === "ar" ? "الرسائل والتعليقات" : "Messages and comments",
        importance: n.AndroidImportance.DEFAULT,
      });
      if (broadcasts === "on") await n.setNotificationChannelAsync("announcements", {
        name: "BeanMora",
        importance: n.AndroidImportance.DEFAULT,
      });
    }
    let permission = await n.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain && choice === "on")
      permission = await n.requestPermissionsAsync();
    if (desired === "on") state = permission.granted ? "on" : "denied";
    if (permission.granted)
      token = (await n.getExpoPushTokenAsync({ projectId, devicePushToken }))
        .data;
  }
  if (token || previous) {
    // Remember the new token before sending: a server commit can outlive a
    // dropped connection. Keep the previous token through a rotation as well.
    if (previous && token && previous !== token)
      await SecureStore.setItemAsync(rotatingKey, previous);
    if (token && token !== previous)
      await SecureStore.setItemAsync(tokenKey, token);
    const rotating = await SecureStore.getItemAsync(rotatingKey);
    if (!proof) {
      proof = randomUUID();
      await SecureStore.setItemAsync(proofKey, proof);
    }
    if (token && social === "on" && supabase) {
      // Keep the account marker even if the reply is lost after commit.
      await SecureStore.setItemAsync(socialKey, account);
      const { error } = await supabase.rpc("sync_social_installation", {
        p_owner: account, p_previous: rotating ?? previous, p_token: token,
        p_platform: Platform.OS, p_proof: proof, p_locale: language, p_broadcasts: broadcasts === "on",
      });
      if (error) throw error;
    } else {
      await apply(rotating ?? previous, token);
    }
    if (!token && rotating && previous !== rotating)
      await apply(previous, null);
    if (!token) await SecureStore.deleteItemAsync(tokenKey);
    if (rotating) await SecureStore.deleteItemAsync(rotatingKey);
    if (token && broadcasts === "on" && account !== "guest" && supabase) {
      const { error } = await supabase.rpc("register_admin_alert_device", { p_token: token, p_proof: proof });
      if (error) throw error;
    }
  }
  return state;
}

export function syncPush(
  choice?: "on" | "off",
  devicePushToken?: DevicePushToken,
  socialOwner?: string,
): Promise<PushState> {
  const run = pending.then(() => synchronize(choice, devicePushToken, socialOwner));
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

export function watchPush(opened: (id: string) => void, activity?: (id: string, tapped: boolean) => void) {
  const valid = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
  let lastTap: string | undefined;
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
          if (valid(data?.notificationId)) {
            if (lastTap !== data.notificationId) activity?.(data.notificationId, true);
            lastTap = data.notificationId;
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
          n.addNotificationReceivedListener(notification => {
            const id = notification.request.content.data?.notificationId;
            if (valid(id)) activity?.(id, false);
          }),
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
