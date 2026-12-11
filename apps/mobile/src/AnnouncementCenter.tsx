import { useEffect, useState } from "react";
import { AppState, Platform } from "./native";
import { publicSupabase, supabase } from "./client";
import { syncPush, watchPush, type SocialPush } from "./announcementPush";

export function AnnouncementCenter({
  visible,
  openRecipe,
  openSocial,
}: {
  visible: boolean;
  openRecipe: (id: string) => void;
  openSocial: (push: SocialPush) => void;
}) {
  const [recipe, setRecipe] = useState<string | null>(null);
  const [social, setSocial] = useState<SocialPush | null>(null);
  useEffect(() => {
    if (visible && recipe) {
      setRecipe(null);
      openRecipe(recipe);
    }
  }, [visible, recipe, openRecipe]);
  useEffect(() => {
    if (visible && social) {
      setSocial(null);
      openSocial(social);
    }
  }, [visible, social, openSocial]);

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
    }, (push) => {
      ++latestTap;
      setRecipe(null);
      setSocial(push);
    });
    const refreshSubscription = () => {
      void syncPush().catch(() => {});
    };
    // Reconcile both entering and leaving an administrator account.
    const signIn = supabase?.auth.onAuthStateChange(event => { if (event === "SIGNED_IN" || event === "SIGNED_OUT") refreshSubscription(); });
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
