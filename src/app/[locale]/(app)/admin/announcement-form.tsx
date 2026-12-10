"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";

export function AnnouncementForm() {
  const t = useTranslations("announcementAdmin");
  const [status, setStatus] = useState<"idle" | "busy" | "ok" | "error">(
    "idle",
  );
  const sending = useRef(false);
  const request = useRef<{ key: string; id: string } | null>(null);
  return (
    <form
      className="mb-8 grid max-w-xl gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (sending.current) return;
        const form = event.currentTarget;
        const fields = new FormData(form);
        const title = String(fields.get("title") ?? "").trim();
        const body = String(fields.get("body") ?? "").trim();
        const recipe = String(fields.get("recipe") ?? "").trim();
        if (!title || !body) {
          setStatus("error");
          return;
        }
        sending.current = true;
        setStatus("busy");
        try {
          const key = JSON.stringify([title, body, recipe]);
          if (request.current?.key !== key)
            request.current = { key, id: crypto.randomUUID() };
          const { error } = await createClient().rpc("publish_announcement", {
            p_id: request.current.id,
            p_title: title,
            p_body: body,
            p_recipe_id: recipe || null,
          });
          if (error) throw error;
          request.current = null;
          form.reset();
          setStatus("ok");
        } catch {
          setStatus("error");
        } finally {
          sending.current = false;
        }
      }}
    >
      <h2 className="text-xl font-semibold">{t("heading")}</h2>
      <fieldset className="grid gap-3" disabled={status === "busy"}>
        <label>
          {t("title")}
          <input
            className="block w-full rounded border p-2"
            name="title"
            maxLength={80}
            required
          />
        </label>
        <label>
          {t("body")}
          <textarea
            className="block w-full rounded border p-2"
            name="body"
            rows={4}
            maxLength={500}
            required
          />
        </label>
        <label>
          {t("recipe")}
          <input
            className="block w-full rounded border p-2"
            name="recipe"
            dir="ltr"
          />
        </label>
        <button
          type="submit"
          className="rounded bg-[var(--color-espresso)] p-3 text-white"
        >
          {t("send")}
        </button>
      </fieldset>
      {status === "ok" && <p role="status">{t("published")}</p>}
      {status === "error" && <p role="alert">{t("error")}</p>}
    </form>
  );
}
