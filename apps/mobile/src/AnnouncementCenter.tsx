import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, Modal, ScrollView, View } from "./native";
import { publicSupabase, catalogScope } from "./client";
import { syncPush, watchPush } from "./announcementPush";
import { Action, Txt, styles, useLabels } from "./ui";

type Announcement = {
  id: string;
  seq: number;
  title: string;
  body: string;
  recipe_id: string | null;
};
const fields = "id,seq,title,body,recipe_id";
const readKey = "announcements.read." + catalogScope;

export function AnnouncementCenter({
  visible,
  openRecipe,
}: {
  visible: boolean;
  openRecipe: (id: string) => void;
}) {
  const L = useLabels();
  const [next, setNext] = useState<Announcement | null>(null);
  const [opened, setOpened] = useState<Announcement | null>(null);
  const seen = useRef(0);
  const refreshRef = useRef<() => void>(() => {});
  const read = useCallback(
    (item: Announcement) => {
      // Opening a newer push must not skip older, unread announcements.
      if (item.id === next?.id) {
        seen.current = Math.max(seen.current, item.seq);
        void AsyncStorage.setItem(readKey, String(seen.current)).catch(
          () => {},
        );
        setNext(null);
        refreshRef.current();
      }
      setOpened(null);
    },
    [next],
  );
  useEffect(() => {
    if (!publicSupabase) return;
    const db = publicSupabase;
    let active = true;
    let generation = 0;
    let ready = false;
    const refresh = async () => {
      if (!ready || !active) return;
      const revision = ++generation;
      const { data, error } = await db
        .from("announcements")
        .select(fields)
        .gt("seq", seen.current)
        .order("seq", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (active && revision === generation && !error) setNext(data);
    };
    refreshRef.current = () => {
      void refresh().catch(() => {});
    };
    void AsyncStorage.getItem(readKey)
      .catch(() => null)
      .then((value) => {
        if (!active) return;
        seen.current = Number(value) || 0;
        ready = true;
        refreshRef.current();
      });
    const resume = () => {
      refreshRef.current();
      void syncPush().catch(() => {});
    };
    const unsubscribe = watchPush((id) => {
      void db
        .from("announcements")
        .select(fields)
        .eq("id", id)
        .maybeSingle()
        .then(({ data }) => {
          if (active && data) setOpened(data);
        });
    }, refreshRef.current);
    void syncPush().catch(() => {});
    const focus = AppState.addEventListener("change", (state) => {
      if (state === "active") resume();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") refreshRef.current();
    }, 60000);
    return () => {
      active = false;
      focus.remove();
      unsubscribe();
      clearInterval(timer);
      refreshRef.current = () => {};
    };
  }, []);
  return (
    <>
      {visible && next && (
        <View style={[styles.card, { padding: 10, gap: 4 }]}>
          <Txt heading numberOfLines={1}>
            {next.title}
          </Txt>
          <Action
            compact
            title={L("قراءة الإعلان", "Read announcement")}
            onPress={() => setOpened(next)}
          />
        </View>
      )}
      <Modal
        visible={visible && !!opened}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (opened) read(opened);
        }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 20,
            backgroundColor: "rgba(0,0,0,0.5)",
          }}
        >
          {opened && (
            <View
              style={[styles.card, { padding: 18, gap: 12, maxHeight: "85%" }]}
            >
              <Txt heading style={styles.subtitle}>
                {opened.title}
              </Txt>
              <ScrollView>
                <Txt>{opened.body}</Txt>
              </ScrollView>
              {opened.recipe_id && (
                <Action
                  title={L("فتح الوصفة", "Open recipe")}
                  onPress={() => {
                    read(opened);
                    openRecipe(opened.recipe_id!);
                  }}
                />
              )}
              <Action title={L("تم", "Done")} onPress={() => read(opened)} />
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}
