import { useEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { AppState, Linking, Platform, View } from "./native";
import { Action, Field, Txt, styles, useLabels } from "./ui";
import { supabase } from "./client";
import { pairTestDevice, syncPush, type PushState } from "./announcementPush";

import { ConfirmDialog } from "./ConfirmDialog";

export function PushPreference({
  invitation = false,
  socialOwner,
}: {
  invitation?: boolean;
  socialOwner?: string;
}) {
  const L = useLabels();
  const [state, setState] = useState<PushState>("unavailable");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void syncPush(undefined, undefined, socialOwner)
        .then((value) => {
          if (active) setState(value);
        })
        // A background refresh that fails (for example while Expo's token
        // service is briefly unreachable) keeps the saved choice quietly. Only
        // a choice the member just made reports an error, so the invitation
        // never reappears on launch for someone who already answered.
        .catch(() => {});
    };
    refresh();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") refresh();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [socialOwner]);
  async function change(choice: "on" | "off") {
    setBusy(true);
    setError(false);
    try {
      setState(await syncPush(choice, undefined, socialOwner));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  // On the home screen nothing is drawn: a member who has not answered yet is
  // asked once, by the device's own permission prompt. One answer covers the
  // member's activity and BeanMora announcements; Settings changes either.
  const asked = useRef(false);
  useEffect(() => {
    if (!invitation || state !== "new" || asked.current) return;
    asked.current = true;
    void (async () => {
      try {
        const answer = await syncPush("on", undefined, socialOwner);
        if (socialOwner && answer === "on" && (await syncPush()) === "new") await syncPush("on");
      } catch {}
    })();
  }, [invitation, state, socialOwner]);
  if (invitation || (!error && state === "unavailable")) return null;
  return (
    <View style={[styles.card, { padding: 12, gap: 6 }]}>
      <Txt>
        {socialOwner ? L("هل ترغب في تلقي إشعارات الرسائل والتعليقات والردود على هذا الجهاز؟",
          "Receive message, comment and reply notifications on this device?") : L(
          "هل ترغب في تلقي إعلانات BeanMora على جهازك؟",
          "Receive BeanMora announcements on this device?",
        )}
      </Txt>
      {error && (
        <Txt accessibilityRole="alert">
          {L(
            "تعذّر تحديث اشتراك الجهاز. حاول مجددًا.",
            "Could not update this device subscription. Try again.",
          )}
        </Txt>
      )}
      {state === "denied" && (
        <Action
          compact
          title={L(
            "فتح إعدادات إشعارات الجهاز",
            "Open device notification settings",
          )}
          onPress={() => {
            void Linking.openSettings().catch(() => setError(true));
          }}
        />
      )}
      {state !== "on" && (
        <Action
          compact
          disabled={busy}
          title={socialOwner ? L("تفعيل إشعارات التفاعل", "Enable activity notifications") : L("تفعيل الإشعارات", "Enable notifications")}
          onPress={() => void change("on")}
        />
      )}
      {(state === "on" || state === "denied" || error) && (
        <Action
          compact
          disabled={busy}
          title={
            socialOwner ? L("إيقاف إشعارات التفاعل", "Turn off activity notifications")
              : L("إيقاف إشعارات الإعلانات", "Turn off announcement notifications")
          }
          onPress={() => void change("off")}
        />
      )}
    </View>
  );
}

export function AdminAnnouncement({ owner }: { owner: string }) {
  const L = useLabels();
  const [admin, setAdmin] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [recipe, setRecipe] = useState("");
  const [status, setStatus] = useState<
    "idle" | "busy" | "ok" | "error" | "preview" | "paired" | "deviceRequired"
  >("idle");
  const [confirming, setConfirming] = useState(false);
  const requests = useRef<
    Partial<Record<"broadcast" | "preview", { key: string; id: string }>>
  >({});
  const sending = useRef(false);
  useEffect(() => {
    let active = true;
    if (supabase)
      void supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", owner)
        .eq("role", "admin")
        .maybeSingle()
        .then(({ data }) => {
          if (active) setAdmin(!!data);
        });
    return () => {
      active = false;
    };
  }, [owner]);
  async function send(mode: "broadcast" | "preview" | "pair") {
    if (!supabase || sending.current) return;
    if (mode !== "pair" && (!title.trim() || !body.trim())) return;
    sending.current = true;
    setConfirming(false);
    setStatus("busy");
    try {
      let destination: string | null = null;
      if (mode !== "broadcast" && Platform.OS !== "web") {
        destination = await pairTestDevice();
        if (!destination) {
          setStatus("deviceRequired");
          return;
        }
        if (mode === "pair") {
          setStatus("paired");
          return;
        }
      }
      if (mode === "pair") return;
      const key = JSON.stringify([
        title.trim(),
        body.trim(),
        recipe.trim(),
        destination,
      ]);
      if (requests.current[mode]?.key !== key)
        requests.current[mode] = { key, id: randomUUID() };
      const args = {
        p_id: requests.current[mode]!.id,
        p_title: title.trim(),
        p_body: body.trim(),
        p_recipe_id: recipe.trim() || null,
      };
      const { error } =
        mode === "broadcast"
          ? await supabase.rpc("publish_announcement", args)
          : await supabase.rpc("send_announcement_preview", {
              ...args,
              p_expected_token: destination,
            });
      if (error) {
        if (error.message === "TEST_DEVICE_REQUIRED") {
          setStatus("deviceRequired");
          return;
        }
        throw error;
      }
      delete requests.current[mode];
      if (mode === "broadcast") {
        setTitle("");
        setBody("");
        setRecipe("");
      }
      setStatus(mode === "broadcast" ? "ok" : "preview");
    } catch {
      setStatus("error");
    } finally {
      sending.current = false;
    }
  }
  if (!admin) return null;
  return (
    <View style={[styles.card, { padding: 16, gap: 10 }]}>
      <Txt heading>
        {L("لوحة الإدارة · إعلان جديد", "Admin · New announcement")}
      </Txt>
      <Field
        label={L("عنوان الإعلان", "Announcement title")}
        maxLength={80}
        editable={status !== "busy"}
        value={title}
        onChangeText={setTitle}
      />
      <Field
        label={L("نص الإعلان", "Announcement message")}
        multiline
        maxLength={500}
        editable={status !== "busy"}
        value={body}
        onChangeText={setBody}
      />
      <Field
        label={L("معرّف وصفة عامة (اختياري)", "Public recipe ID (optional)")}
        value={recipe}
        editable={status !== "busy"}
        autoCapitalize="none"
        onChangeText={setRecipe}
      />
      <Action
        title={L("إرسال للكل", "Send to everyone")}
        disabled={!title.trim() || !body.trim() || status === "busy"}
        onPress={() => setConfirming(true)}
      />
      <Action
        title={L("إرسال تجريبي لجهازي", "Send a test to my device")}
        disabled={status === "busy" || !title.trim() || !body.trim()}
        onPress={() => void send("preview")}
      />
      {Platform.OS !== "web" && (
        <Action
          compact
          title={L(
            "ربط هذا الجهاز للاختبار من لوحة الويب",
            "Pair this device for web tests",
          )}
          disabled={status === "busy"}
          onPress={() => void send("pair")}
        />
      )}
      {status === "paired" && (
        <Txt>
          {L(
            "يمكنك الإرسال التجريبي لهذا الجهاز من لوحة الويب لمدة ١٥ دقيقة.",
            "Web tests will use this device for 15 minutes.",
          )}
        </Txt>
      )}
      {status === "deviceRequired" && (
        <Txt accessibilityRole="alert">
          {L(
            "فعّل الإشعارات على هاتف المدير، ثم اضغط «ربط هذا الجهاز للاختبار من لوحة الويب» عند الاختبار من المتصفح.",
            "Enable notifications on the admin phone. For browser tests, tap Pair this device for web tests on that phone.",
          )}
        </Txt>
      )}
      {status === "preview" && (
        <Txt>
          {L(
            "أُدرج الإشعار التجريبي لجهازك فقط.",
            "Test notification queued for your device only.",
          )}
        </Txt>
      )}
      <ConfirmDialog
        inline
        visible={confirming}
        title={L("تأكيد الإرسال للكل", "Confirm sending to everyone")}
        message={
          L(
            "سيُرسل الإشعار إلى الأجهزة التي فعّلت الإشعارات.",
            "Send this notification to subscribed devices?",
          ) +
          "\n" +
          title.trim()
        }
        confirmLabel={L("تأكيد الإرسال", "Confirm send")}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void send("broadcast")}
      />
      {status === "ok" && (
        <Txt>
          {L(
            "أُدرج الإشعار في قائمة الإرسال للأجهزة المشتركة.",
            "Notification queued for subscribed devices.",
          )}
        </Txt>
      )}
      {status === "error" && (
        <Txt accessibilityRole="alert">
          {L(
            "تعذّر تأكيد النشر. تحقق من الوصفة والاتصال ثم أعد المحاولة.",
            "Publication could not be confirmed. Check the recipe and connection, then retry.",
          )}
        </Txt>
      )}
    </View>
  );
}
