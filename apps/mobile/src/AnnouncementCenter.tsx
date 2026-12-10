import { useEffect, useState } from "react";
import { AppState, Platform } from "./native";
import { publicSupabase } from "./client";
import { syncPush, watchPush } from "./announcementPush";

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
    const refreshSubscription = () => { void syncPush().catch(() => {}); };
    refreshSubscription();
    const focus = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshSubscription();
    });
    return () => {
      active = false;
      unsubscribe();
      focus.remove();
    };
  }, []);
  return null;
}
