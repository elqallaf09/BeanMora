import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "./native";
import { publicSupabase, supabase } from "./client";
import { setPushLanguage, syncPush, watchPush } from "./announcementPush";

export function AnnouncementCenter({
  visible,
  openRecipe,
  activity, locale,
}: {
  visible: boolean;
  openRecipe: (id: string) => void;
  activity: (id: string, tapped: boolean) => void;
  locale: string;
}) {
  const onActivity = useRef(activity);
  onActivity.current = activity;
  useEffect(() => {
    setPushLanguage(locale);
    if (Platform.OS !== "web") void syncPush().catch(() => {});
  }, [locale]);
  const [recipe, setRecipe] = useState<string | null>(null);
  useEffect(() => {
    if (visible && recipe) {
      setRecipe(null);
      openRecipe(recipe);
    }
  }, [visible, recipe, openRecipe]);

  useEffect(() => {
    const db = publicSupabase;
    if (!db || Platform.OS === "web") return;
    let active = true;
    let latestTap = 0;
    const unsubscribe = watchPush(async (id) => {
      const tap = ++latestTap;
      setRecipe(null);
      const { data } = await db.from("announcements").select("recipe_id")
        .eq("id", id).maybeSingle();
      if (active && tap === latestTap && data?.recipe_id) setRecipe(data.recipe_id);
    }, (id, tapped) => { if (active) onActivity.current(id, tapped); });
    const refreshSubscription = () => {
      void syncPush().catch(() => {});
    };
    // Reconcile both entering and leaving an administrator account.
    const signIn = supabase?.auth.onAuthStateChange(event => { if (event === "SIGNED_IN" || event === "SIGNED_OUT") refreshSubscription(); });
    const focus = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshSubscription();
    });
    return () => {
      active = false;
      signIn?.data.subscription.unsubscribe();
      unsubscribe();
      focus.remove();
    };
  }, []);
  return null;
}
