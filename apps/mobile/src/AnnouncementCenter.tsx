import { useEffect, useState } from "react";
import { AppState, Platform } from "./native";
import { publicSupabase, supabase } from "./client";
import { registerAdminAlerts, syncPush, watchPush } from "./announcementPush";

export function AnnouncementCenter({
  visible,
  openRecipe,
}: {
  visible: boolean;
  openRecipe: (id: string) => void;
}) {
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
    });
    const refreshSubscription = () => {
      void syncPush().then(state => (state === "on" ? registerAdminAlerts() : false)).catch(() => {});
    };
    // Signing in on this phone may make it an admin's phone.
    const signIn = supabase?.auth.onAuthStateChange(event => { if (event === "SIGNED_IN") refreshSubscription(); });
    refreshSubscription();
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
