import { useEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { AppState, Linking, View } from "./native";
import { Action, Field, Txt, styles, useLabels } from "./ui";
import { supabase } from "./client";
import { syncPush, type PushState } from "./announcementPush";

export function PushPreference({
  invitation = false,
}: {
  invitation?: boolean;
}) {
  const L = useLabels();
  const [state, setState] = useState<PushState>("unavailable");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void syncPush()
        .then((value) => {
          if (active) setState(value);
        })
        .catch(() => {
          if (active) setError(true);
        });
    };
    refresh();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") refresh();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  async function change(choice: "on" | "off") {
    setBusy(true);
    setError(false);
    try {
      setState(await syncPush(choice));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (!error && (state === "unavailable" || (invitation && state !== "new")))
    return null;
  return (
    <View style={[styles.card, { padding: 12, gap: 6 }]}>
      <Txt>
        {L(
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
          title={L("تفعيل الإشعارات", "Enable notifications")}
          onPress={() => void change("on")}
        />
      )}
      {(invitation || state === "on" || state === "denied" || error) && (
        <Action
          compact
          disabled={busy}
          title={
            invitation
              ? L("لاحقًا", "Later")
              : L("إيقاف إشعارات الجهاز", "Turn off device notifications")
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
  const [status, setStatus] = useState<"idle" | "busy" | "ok" | "error">(
    "idle",
  );
  const request = useRef<{ key: string; id: string } | null>(null);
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
  async function publish() {
    if (!supabase || sending.current || !title.trim() || !body.trim()) return;
    sending.current = true;
    setStatus("busy");
    try {
      const key = JSON.stringify([title, body, recipe]);
      if (request.current?.key !== key)
        request.current = { key, id: randomUUID() };
      const { error } = await supabase.rpc("publish_announcement", {
        p_id: request.current.id,
        p_title: title.trim(),
        p_body: body.trim(),
        p_recipe_id: recipe.trim() || null,
      });
      if (error) throw error;
      setTitle("");
      setBody("");
      setRecipe("");
      request.current = null;
      setStatus("ok");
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
        onPress={() => void publish()}
      />
      {status === "ok" && (
        <Txt>
          {L(
            "نُشر الإعلان وأُدرجت إشعارات الأجهزة في قائمة الإرسال.",
            "Announcement published. Device notifications are queued.",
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
