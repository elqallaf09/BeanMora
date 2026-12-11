import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInThisContext } from "node:vm";
import ts from "typescript";

const filename = new URL("../src/announcementPush.native.ts", import.meta.url);
const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
});

function fixture(platform) {
  const storage = new Map();
  const events = [];
  const changes = [];
  const pairings = [], social = [];
  const account = { id: null };
  const adminTokens = new Set();
  const permissions = { granted: false, allow: false, failSync: false };
  const expo = {
    setNotificationHandler: (handler) => { expo.handler = handler; },
    addNotificationResponseReceivedListener: cb => { expo.tap = cb; return { remove() {} }; },
    addNotificationReceivedListener: cb => { expo.receive = cb; return { remove() {} }; },
    clearLastNotificationResponse: () => { expo.last = null; },
    addPushTokenListener: () => ({ remove() {} }),
    getLastNotificationResponse: () => expo.last ?? null,
    AndroidImportance: { DEFAULT: 3 },
    setNotificationChannelAsync: async () => {
      events.push("channel");
    },
    getPermissionsAsync: async () => ({
      granted: permissions.granted,
      canAskAgain: true,
    }),
    requestPermissionsAsync: async () => {
      events.push("prompt");
      permissions.granted = permissions.allow;
      return { granted: permissions.granted };
    },
    getExpoPushTokenAsync: async ({ projectId, devicePushToken }) => {
      assert.equal(projectId, "project");
      return { data: devicePushToken?.data ?? "initial-token" };
    },
  };
  const modules = {
    expo: { isRunningInExpoGo: () => false },
    "expo-crypto": { randomUUID: () => "install-proof" },
    "expo-secure-store": {
      getItemAsync: async (key) => storage.get(key) ?? null,
      setItemAsync: async (key, value) => storage.set(key, value),
      deleteItemAsync: async (key) => storage.delete(key),
    },
    "react-native": { Platform: { OS: platform } },
    "../app.json": { expo: { extra: { eas: { projectId: "project" } } } },
    "expo-notifications": expo,
    "./client": {
      supabase: {
        auth: { getSession: async () => ({ data: { session: account.id ? { user: { id: account.id } } : null } }) },
        rpc: async (method, args) => {
          if (method === "sync_social_installation") {
            assert.equal(args.p_owner, account.id);
            assert.equal(args.p_proof, "install-proof");
            social.push(args);
            return { error: permissions.failSync ? new Error("offline") : null };
          }
          if (method === "register_admin_alert_device") {
            if (account.id === "admin") adminTokens.add(args.p_token);
            return { data: account.id === "admin", error: null };
          }
          assert.equal(method, "pair_announcement_test_device");
          pairings.push(args);
          return { error: null };
        },
      },
      publicSupabase: {
        rpc: async (method, args) => {
          assert.equal(method, "sync_announcement_installation");
          assert.equal(args.p_proof, "install-proof");
          changes.push([args.p_previous, args.p_token, args.p_platform]);
          if (!permissions.failSync && args.p_previous !== args.p_token) adminTokens.delete(args.p_previous);
          return { error: permissions.failSync ? new Error("offline") : null };
        },
      },
    },
  };
  const exports = {};
  runInThisContext("(function(require,exports){" + outputText + "\n})", {
    filename: filename.pathname,
  })((id) => {
    assert.ok(id in modules, id);
    return modules[id];
  }, exports);
  return {
    permissions, account, adminTokens,
    events,
    changes,
    pairings, social, language: exports.setPushLanguage,
    watch: exports.watchPush,
    expo,
    sync: exports.syncPush,
    pair: exports.pairTestDevice,
  };
}

for (const platform of ["ios", "android"]) {
  test(platform + ": consent is per member, independent of broadcasts, and survives rotation", async () => {
    const f = fixture(platform);
    f.account.id = "member";
    f.permissions.allow = true;
    f.language("fr");
    await f.sync("on");
    assert.equal(f.social.length, 0);
    assert.equal(await f.sync("on", undefined, "member"), "on");
    assert.equal(f.social.at(-1).p_broadcasts, true);
    assert.equal(await f.sync("off"), "off");
    assert.equal(f.social.at(-1).p_broadcasts, false);
    await f.sync(undefined, { type: platform, data: "rotated" });
    assert.equal(f.social.at(-1).p_token, "rotated");
    assert.equal(f.social.at(-1).p_locale, "fr");
    f.account.id = "other";
    f.permissions.failSync = true;
    await assert.rejects(f.sync(), /offline/);
    f.permissions.failSync = false;
    assert.equal(await f.sync(undefined, undefined, "other"), "new");
    assert.ok(f.changes.some(([from,to]) => from === "rotated" && !to));
    assert.equal(await f.sync("on", undefined, "member"), "unavailable");
    assert.ok(f.social.every(item => item.p_owner === "member"));
  });
  test(platform + ": disabling activity on an opted-in phone unlinks before restoring broadcasts", async () => {
    const f = fixture(platform);
    f.account.id = "member";
    f.permissions.allow = true;
    await f.sync("on");
    await f.sync("on", undefined, "member");
    await f.sync("off", undefined, "member");
    assert.deepEqual(f.changes.at(-2), ["initial-token", null, platform]);
    assert.equal(f.changes.at(-1)[1], "initial-token");
    assert.equal(f.social.length, 1);
  });
  test(platform + ": a cold tap is handled once, a foreground receipt only updates activity", async () => {
    const f = fixture(platform);
    const id = "11111111-1111-4111-8111-111111111111";
    const notification = { request: { content: { data: { notificationId: id } } } };
    f.expo.last = { notification };
    const events = [];
    const stop = f.watch(() => assert.fail("wrong destination"), (...args) => events.push(args));
    await new Promise(setImmediate);
    f.expo.tap({ notification });
    f.expo.receive(notification);
    f.expo.tap({ notification: { request: { content: { data: { notificationId: "invalid" } } } } });
    assert.deepEqual(events, [[id, true], [id, false]]);
    assert.equal(f.expo.last, null);
    stop();
  });
  for (const next of [null, "member"]) {
    test(platform + ": changing admin session to " + next + " removes private pushes but keeps opt-in", async () => {
      const f = fixture(platform);
      f.account.id = "admin";
      f.permissions.allow = true;
      await f.sync("on");
      assert.ok(f.adminTokens.has("initial-token"));
      f.account.id = next;
      f.permissions.failSync = true;
      await assert.rejects(f.sync(), /offline/);
      f.permissions.failSync = false;
      assert.equal(await f.sync(), "on");
      assert.equal(f.adminTokens.size, 0);
      assert.deepEqual(f.changes.slice(-2), [
        ["initial-token", null, platform],
        ["initial-token", "initial-token", platform],
      ]);
      assert.equal(f.events.filter(event => event === "prompt").length, 1);
    });
  }
  test(platform + ": foreground broadcasts and previews stay silent", async () => {
    const f = fixture(platform);
    const stop = f.watch(() => assert.fail("Receipt must not navigate"));
    await new Promise(setImmediate);
    for (const data of [{ announcementId: "broadcast" }, { announcementPreview: true }]) {
      assert.deepEqual(await f.expo.handler.handleNotification({ request: { content: { data } } }), {
        shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false,
      });
    }
    stop();
  });
  test(
    platform +
      ": only an opted-in installation can pair its own token for previews",
    async () => {
      const f = fixture(platform);
      assert.equal(await f.pair(), null);
      assert.deepEqual(f.pairings, []);
      f.permissions.allow = true;
      await f.sync("on");
      assert.equal(await f.pair(), "initial-token");
      assert.deepEqual(f.pairings, [
        { p_token: "initial-token", p_proof: "install-proof" },
      ]);
      await f.sync("off");
      assert.equal(await f.pair(), null);
    },
  );
  test(
    platform +
      ": the OS prompt requires explicit consent and denial does not register the device",
    async () => {
      const f = fixture(platform);
      assert.equal(await f.sync(), "new");
      assert.equal(await f.sync("off"), "off");
      assert.equal(await f.sync(), "off");
      assert.deepEqual(f.events, []);
      assert.equal(await f.sync("on"), "denied");
      assert.equal(await f.sync(), "denied");
      assert.deepEqual(
        f.events.filter((x) => x === "prompt"),
        ["prompt"],
      );
      if (platform === "android") assert.equal(f.events[0], "channel");
      assert.deepEqual(f.changes, []);
    },
  );

  test(
    platform +
      ": token rotation and offline opt-out are reconciled on the next launch",
    async () => {
      const f = fixture(platform);
      f.permissions.allow = true;
      assert.equal(await f.sync("on"), "on");
      assert.deepEqual(f.changes.at(-1), [null, "initial-token", platform]);
      await f.sync(undefined, { type: platform, data: "rotated-token" });
      assert.deepEqual(f.changes.at(-1), [
        "initial-token",
        "rotated-token",
        platform,
      ]);
      f.permissions.failSync = true;
      await assert.rejects(() => f.sync("off"), /offline/);
      f.permissions.failSync = false;
      assert.equal(await f.sync(), "off");
      assert.deepEqual(f.changes.at(-1), ["rotated-token", null, platform]);
    },
  );

  test(
    platform +
      ": revoking OS permission removes a previously registered device",
    async () => {
      const f = fixture(platform);
      f.permissions.allow = true;
      await f.sync("on");
      f.permissions.granted = false;
      assert.equal(await f.sync(), "denied");
      assert.deepEqual(f.changes.at(-1), ["initial-token", null, platform]);
      assert.equal(f.events.filter((x) => x === "prompt").length, 1);
    },
  );
}
