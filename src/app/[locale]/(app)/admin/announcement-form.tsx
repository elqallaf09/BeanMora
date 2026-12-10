"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

type SendMode = "broadcast" | "preview";
type Draft = { title: string; body: string; recipe: string };
const empty: Draft = { title: "", body: "", recipe: "" };

export function AnnouncementForm() {
  const t = useTranslations("announcementAdmin");
  const [draft, setDraft] = useState<Draft>(empty);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "busy" | "published" | "previewQueued" | "deviceRequired" | "error"
  >("idle");
  const sending = useRef(false);
  const attempts = useRef<
    Partial<Record<SendMode, { key: string; id: string }>>
  >({});
  const ready =
    !!draft.title.trim() && !!draft.body.trim() && status !== "busy";

  async function send(mode: SendMode) {
    if (!ready || sending.current) return;
    sending.current = true;
    setConfirming(false);
    setStatus("busy");
    try {
      const title = draft.title.trim(),
        body = draft.body.trim(),
        recipe = draft.recipe.trim();
      const key = JSON.stringify([title, body, recipe]);
      if (attempts.current[mode]?.key !== key)
        attempts.current[mode] = { key, id: crypto.randomUUID() };
      const { error } = await createClient().rpc(
        mode === "broadcast"
          ? "publish_announcement"
          : "send_announcement_preview",
        {
          p_id: attempts.current[mode]!.id,
          p_title: title,
          p_body: body,
          p_recipe_id: recipe || null,
        },
      );
      if (error) {
        setStatus(
          error.message === "TEST_DEVICE_REQUIRED" ? "deviceRequired" : "error",
        );
        return;
      }
      delete attempts.current[mode];
      if (mode === "broadcast") setDraft(empty);
      setStatus(mode === "broadcast" ? "published" : "previewQueued");
    } catch {
      setStatus("error");
    } finally {
      sending.current = false;
    }
  }

  return (
    <form
      className="mb-8 grid max-w-xl gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) setConfirming(true);
      }}
    >
      <h2 className="text-xl font-semibold">{t("heading")}</h2>
      <fieldset className="grid gap-3" disabled={status === "busy"}>
        <label>
          {t("title")}
          <input
            name="title"
            className="block w-full rounded border p-2"
            maxLength={80}
            required
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </label>
        <label>
          {t("body")}
          <textarea
            name="body"
            rows={4}
            className="block w-full rounded border p-2"
            maxLength={500}
            required
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          />
        </label>
        <label>
          {t("recipe")}
          <input
            name="recipe"
            dir="ltr"
            className="block w-full rounded border p-2"
            value={draft.recipe}
            onChange={(e) => setDraft({ ...draft, recipe: e.target.value })}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          disabled={!ready}
          onClick={() => void send("preview")}
        >
          {t("preview")}
        </Button>
        <Button type="submit" disabled={!ready}>
          {t("send")}
        </Button>
      </fieldset>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogTitle>{t("confirmHeading")}</DialogTitle>
          <DialogDescription>{t("confirmAudience")}</DialogDescription>
          <p className="break-words font-semibold">{draft.title}</p>
          <p className="whitespace-pre-wrap break-words">{draft.body}</p>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirming(false)}
            >
              {t("cancel")}
            </Button>
            <Button type="button" onClick={() => void send("broadcast")}>
              {t("confirmSend")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {(status === "published" || status === "previewQueued") && (
        <p role="status">{t(status)}</p>
      )}
      {(status === "error" || status === "deviceRequired") && (
        <p role="alert">{t(status)}</p>
      )}
    </form>
  );
}
