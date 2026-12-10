import { useLabels } from './ui';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useVideoPlayer, VideoView } from "expo-video";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  ActivityIndicator,
  AppState,
  Image,
  Modal,
  PanResponder,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  View,
} from "./native";
import { Icon, IconButton, Language, Txt } from "./ui";
import { MemberAvatar } from "./MemberAvatar";
import { useContentMedia } from "./useContentMedia";
import { ViewInsights } from "./ViewInsights";
import { supabase } from "./client";
import { recordStoryView } from "./core/community-social";
import { recordGuestView } from "./core/guest-views";
import type { CoffeeStory } from "./core/community-social";
import type { MemberIdentity } from "./core/member-social";
import { StoryOverlayLayer } from "./StoryOverlayLayer";
import { parseStoryOverlays, type StorySticker } from "./storyOverlays";

export function StoryViewer({
  stories,
  initialId,
  profiles,
  owner,
  close,
  remove,
  report,
  busy,
  suspended,
  overlay,
  openSticker,
}: {
  /** Opens the recipe, coffee or roastery a story sticker points to. */
  openSticker?: (sticker: StorySticker) => void;
  stories: CoffeeStory[];
  initialId: string;
  profiles: Record<string, MemberIdentity>;
  owner: string | null;
  close: () => void;
  remove: (story: CoffeeStory) => void;
  report: (story: CoffeeStory) => void;
  busy: boolean;
  suspended?: boolean;
  overlay?: ReactNode;
}) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === "ar";
  const [index, setIndex] = useState(
    Math.max(
      0,
      stories.findIndex((s) => s.id === initialId),
    ),
  );
  const [held, setHeld] = useState(false),
    [foreground, setForeground] = useState(
      AppState.currentState !== "background",
    ),
    [progress, setProgress] = useState(0),
    // Kept for the whole viewing session, like other story apps: once the
    // member silences one clip the next ones stay silent.
    [silenced, setSilenced] = useState(false);
  const current = stories[index];
  const [viewersOpen, setViewersOpen] = useState(false),
    [readyId, setReadyId] = useState("");
  const recorded = useRef(new Set<string>());
  const paused = held || busy || suspended || viewersOpen || !foreground;
  useEffect(() => {
    if (supabase && !owner && current && readyId === current.id && !paused) {
      // A visitor without an account still counts, without a name.
      const guest = "guest:" + current.id;
      if (recorded.current.has(guest)) return;
      recorded.current.add(guest);
      void recordGuestView(supabase, "story", current.id).catch(() => recorded.current.delete(guest));
      return;
    }
    if (
      !supabase ||
      !owner ||
      !current ||
      owner === current.user_id ||
      readyId !== current.id ||
      paused
    )
      return;
    const key = owner + ":" + current.id;
    if (recorded.current.has(key)) return;
    recorded.current.add(key);
    void recordStoryView(supabase, current.id).catch(() =>
      recorded.current.delete(key),
    );
  }, [owner, current?.id, readyId, paused]);
  const step = useCallback(
    (direction: number) => {
      setHeld(false);
      setViewersOpen(false);
      if (index + direction >= stories.length) close();
      else if (index + direction >= 0) {
        setProgress(0);
        setIndex(index + direction);
      }
    },
    [index, stories.length, close],
  );
  useEffect(() => {
    const event = AppState.addEventListener("change", (state) =>
      setForeground(state === "active"),
    );
    return () => event.remove();
  }, []);
  useEffect(() => {
    if (!current?.expires_at) {
      close();
      return;
    }
    const remaining = Date.parse(current.expires_at) - Date.now();
    if (remaining <= 0) {
      step(1);
      return;
    }
    const timer = setTimeout(() => step(1), Math.min(remaining, 2147483647));
    return () => clearTimeout(timer);
  }, [current, step, close]);
  const ownStory = Boolean(owner && current?.user_id === owner);
  // A browser can deliver a click to a navigation target just after a swipe.
  const swiped = useRef(false);
  const swipeState = useRef({ ar, busy, suspended, ownStory, close, step });
  swipeState.current = { ar, busy, suspended, ownStory, close, step };
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => {
      const state = swipeState.current;
      return !state.suspended && !state.busy &&
        (Math.abs(g.dx) > 25 || g.dy > 35 || (state.ownStory && g.dy < -35));
    },
    onPanResponderGrant: () => { swiped.current = true; },
    onPanResponderRelease: (_, g) => {
      const state = swipeState.current;
      if (Math.abs(g.dy) > Math.abs(g.dx)) {
        if (g.dy > 70) state.close();
        else if (state.ownStory && g.dy < -60) setViewersOpen(true);
      } else if (Math.abs(g.dx) > 60) {
        state.step((g.dx < 0 ? 1 : -1) * (state.ar ? -1 : 1));
      }
    },
  }), []);
  if (!current) return null;
  const member = profiles[current.user_id];
  const drawn = parseStoryOverlays(current.overlays);
  return (
    <Modal
      visible
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (viewersOpen) setViewersOpen(false);
        else if (!suspended && !busy) close();
      }}
      statusBarTranslucent
    >
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" />
        <SafeAreaView
          testID="story-viewer"
          accessibilityViewIsModal
          style={{ flex: 1, backgroundColor: "#090909" }}
        >
          <View
            style={{
              flex: 1,
              width: "100%",
              maxWidth: 600,
              alignSelf: "center",
            }}
            accessibilityElementsHidden={viewersOpen}
            importantForAccessibility={viewersOpen ? "no-hide-descendants" : "auto"}
            aria-hidden={viewersOpen}
            pointerEvents={viewersOpen ? "none" : "auto"}
            {...swipe.panHandlers}
          >
            <StoryMedia
              key={current.id}
              story={current}
              paused={Boolean(paused)}
              background={drawn?.bg}
              muted={silenced || Boolean(current.muted)}
              next={() => step(1)}
              progress={setProgress}
              viewable={() => setReadyId(current.id)}
            />
            {stories[index + 1] ? (
              <StoryPreload key={stories[index + 1].id} story={stories[index + 1]} />
            ) : null}
            <View style={[StyleSheet.absoluteFill, { direction: "ltr", flexDirection: "row" }]}>
              {[ar ? 1 : -1, ar ? -1 : 1].map((direction) => (
                <Pressable
                  key={direction}
                  accessibilityRole="button"
                  accessibilityLabel={
                    direction === 1
                      ? ar
                        ? "القصة التالية"
                        : i18nUi("القصة التالية", "Next story")
                      : ar
                        ? "القصة السابقة"
                        : i18nUi("القصة السابقة", "Previous story")
                  }
                  onPressIn={() => { swiped.current = false; }}
                  onPress={() => {
                    if (!swiped.current) step(direction);
                    swiped.current = false;
                  }}
                  onLongPress={() => setHeld(true)}
                  onPressOut={() => setHeld(false)}
                  style={{ flex: direction === 1 ? 2 : 1 }}
                />
              ))}
            </View>
            <StoryOverlayLayer
              key={"overlays" + current.id}
              overlays={drawn}
              onSticker={openSticker ? (sticker) => { close(); openSticker(sticker); } : undefined}
            />
            <View
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                padding: 12,
                gap: 10,
                backgroundColor: "#0007",
              }}
            >
              <View
                testID="story-progress"
                style={{ direction: ar ? "rtl" : "ltr", flexDirection: "row", gap: 4 }}
              >
                {stories.map((s, i) => (
                  <View
                    key={s.id}
                    style={{
                      flex: 1,
                      height: 3,
                      backgroundColor: "#FFFFFF55",
                      borderRadius: 3,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        height: 3,
                        width: `${i < index ? 100 : i === index ? progress * 100 : 0}%`,
                        backgroundColor: "#FFFFFF",
                      }}
                    />
                  </View>
                ))}
              </View>
              <View
                style={{
                  direction: ar ? "rtl" : "ltr",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <MemberAvatar
                  name={member?.name ?? ""}
                  url={member?.avatar_url}
                  size={34}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt
                    numberOfLines={1}
                    style={{
                      fontWeight: "700",
                      fontSize: 14,
                      color: "#FFFFFF",
                    }}
                  >
                    {member?.name ?? (ar ? "عضو" : i18nUi("عضو", "Member"))}
                  </Txt>
                  <Txt style={{ fontSize: 11, color: "#FFFFFF" }}>
                    {new Date(current.created_at).toLocaleTimeString(
                      ar ? "ar-KW-u-nu-latn" : "en",
                      { hour: "2-digit", minute: "2-digit" },
                    )}
                  </Txt>
                </View>
                <IconButton
                  name={paused ? "play" : "pause"}
                  label={
                    paused
                      ? ar
                        ? "تشغيل القصة"
                        : i18nUi("تشغيل القصة", "Play story")
                      : ar
                        ? "إيقاف القصة مؤقتًا"
                        : i18nUi("إيقاف القصة مؤقتًا", "Pause story")
                  }
                  color="#FFFFFF"
                  onPress={() => setHeld((v) => !v)}
                />
                {current.media_type === "video" ? (
                  current.muted ? (
                    <View
                      testID="story-muted-by-author"
                      accessible
                      accessibilityLabel={i18nUi("نُشر هذا الفيديو بدون صوت", "This video was published without sound")}
                      style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", opacity: 0.6 }}
                    >
                      <Icon name="mute" size={23} color="#FFFFFF" />
                    </View>
                  ) : (
                    <IconButton
                      name={silenced ? "mute" : "sound"}
                      color="#FFFFFF"
                      selected={silenced}
                      label={silenced ? i18nUi("تشغيل الصوت", "Turn sound on") : i18nUi("كتم الصوت", "Mute sound")}
                      onPress={() => setSilenced((v) => !v)}
                    />
                  )
                ) : null}
                {current.user_id === owner ? (
                  <IconButton
                    name="trash"
                    color="#FFFFFF"
                    label={ar ? "حذف القصة" : i18nUi("حذف القصة", "Delete story")}
                    onPress={() => remove(current)}
                  />
                ) : owner ? (
                  <IconButton
                    name="more"
                    color="#FFFFFF"
                    label={
                      ar ? "بلاغ: خارج موضوع القهوة" : i18nUi("بلاغ: خارج موضوع القهوة", "Report off-topic story")
                    }
                    onPress={() => report(current)}
                  />
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={ar ? "إغلاق القصة" : i18nUi("إغلاق القصة", "Close story")}
                  onPress={close}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Txt style={{ fontSize: 27, color: "#FFFFFF" }}>×</Txt>
                </Pressable>
              </View>
            </View>
            {current.caption ? (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  bottom: owner === current.user_id ? 80 : 30,
                  left: 16,
                  right: 16,
                  backgroundColor: "#0007",
                  padding: 12,
                  borderRadius: 12,
                }}
              >
                <Txt
                  numberOfLines={5}
                  style={{ color: "#FFFFFF", fontSize: 16 }}
                >
                  {current.caption}
                </Txt>
              </View>
            ) : null}
          </View>
          {owner && owner === current.user_id ? (
            <ViewInsights
              key={current.id}
              kind="story"
              owner={owner}
              target={current.id}
              storyOpen={viewersOpen}
              onOpenChange={setViewersOpen}
              buttonStyle={{
                position: "absolute",
                bottom: 18,
                left: 24,
                backgroundColor: "#0009",
                borderRadius: 18,
                zIndex: 2,
              }}
            />
          ) : null}
          {overlay}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
function StoryMedia({
  story,
  paused,
  muted,
  background,
  next,
  progress,
  viewable,
}: {
  story: CoffeeStory;
  paused: boolean;
  muted: boolean;
  /** A text-only story: the colour is the whole picture, so nothing is downloaded. */
  background?: string;
  next: () => void;
  progress: (n: number) => void;
  viewable: () => void;
}) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === "ar";
  const url = useContentMedia("storage://coffee-stories/" + story.media_path);
  const plain = story.media_type === "image" && !!background;
  const [ready, setReady] = useState(plain),
    [failed, setFailed] = useState(false);
  const shown = useRef(viewable);
  shown.current = viewable;
  useEffect(() => {
    if (plain) shown.current();
  }, [plain]);
  const elapsed = useRef(0),
    advance = useRef(next);
  advance.current = next;
  const loadingLabel = ar ? "جارٍ تحميل القصة…" : i18nUi("جارٍ تحميل القصة…", "Loading story…");
  useEffect(() => {
    if (story.media_type !== "image" || paused || !ready || failed) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      elapsed.current += now - last;
      last = now;
      progress(Math.min(1, elapsed.current / 7000));
      if (elapsed.current >= 7000) {
        clearInterval(timer);
        advance.current();
      }
    }, 100);
    return () => clearInterval(timer);
  }, [paused, ready, failed, progress, story.media_type]);
  if (failed)
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 20 }}>
        <Txt accessibilityRole="alert" style={{ color: "#FFFFFF" }}>
          {ar
            ? "تعذّر عرض هذه القصة. انتقل للقصة التالية."
            : i18nUi("تعذّر عرض هذه القصة. انتقل للقصة التالية.", "Could not display this story. Tap for the next story.")}
        </Txt>
      </View>
    );
  if (plain) return <View testID="story-text-background" style={{ flex: 1, backgroundColor: background }} />;
  if (!url) return <StoryLoading label={loadingLabel} />;
  return (
    <View style={{ flex: 1 }}>
      {story.media_type === "video" ? (
        <StoryVideo
          url={url}
          paused={paused}
          muted={muted}
          next={next}
          progress={progress}
          failed={() => setFailed(true)}
          viewable={() => {
            setReady(true);
            viewable();
          }}
        />
      ) : (
        <Image
          source={{ uri: url }}
          resizeMode="contain"
          accessibilityLabel={story.caption || (ar ? "قصة قهوة" : i18nUi("قصة قهوة", "Coffee story"))}
          style={{ flex: 1, width: "100%" }}
          onLoad={() => {
            setReady(true);
            viewable();
          }}
          onError={() => setFailed(true)}
        />
      )}
      {ready ? null : (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <StoryLoading label={loadingLabel} />
        </View>
      )}
    </View>
  );
}
// The media can take a few seconds on mobile data. A black screen with no
// indicator reads as a frozen app, so the wait is always labelled.
function StoryLoading({ label }: { label: string }) {
  return (
    <View
      testID="story-loading"
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 20 }}
    >
      <ActivityIndicator size="large" color="#FFFFFF" />
      <Txt style={{ color: "#FFFFFF" }}>{label}</Txt>
    </View>
  );
}
// Resolves and warms the next story while the current one plays, so moving on
// does not start from an empty screen.
function StoryPreload({ story }: { story: CoffeeStory }) {
  const url = useContentMedia("storage://coffee-stories/" + story.media_path);
  useEffect(() => {
    if (url && story.media_type === "image") void Image.prefetch(url).catch(() => undefined);
  }, [url, story.media_type]);
  return null;
}
function safely(action: () => void) {
  try {
    action();
  } catch {
    // The player is already released; there is nothing left to stop.
  }
}
function StoryVideo({
  url,
  paused,
  muted,
  next,
  progress,
  failed,
  viewable,
}: {
  url: string;
  paused: boolean;
  muted: boolean;
  next: () => void;
  progress: (n: number) => void;
  failed: () => void;
  viewable: () => void;
}) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.1;
    p.muted = muted;
    p.play();
  });
  useEffect(() => {
    safely(() => {
      player.muted = muted;
    });
  }, [player, muted]);
  const advance = useRef(next),
    onFail = useRef(failed);
  advance.current = next;
  onFail.current = failed;
  const onViewable = useRef(viewable);
  onViewable.current = viewable;
  useEffect(() => {
    // expo-video releases the native player when this view unmounts, and that
    // can happen before this cleanup runs. Touching a released player throws,
    // which used to replace the whole screen with the recovery page when the
    // last story finished.
    safely(() => (paused ? player.pause() : player.play()));
    return () => safely(() => player.pause());
  }, [player, paused]);
  useEffect(() => {
    const end = player.addListener("playToEnd", () => advance.current());
    const time = player.addListener("timeUpdate", (event) => {
      if (event.currentTime > 0 && player.playing) onViewable.current();
      if (player.duration > 0)
        progress(Math.min(1, event.currentTime / player.duration));
    });
    const status = player.addListener("statusChange", (event) => {
      if (event.status === "error") onFail.current();
    });
    return () => {
      safely(() => end.remove());
      safely(() => time.remove());
      safely(() => status.remove());
    };
  }, [player, progress]);
  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="contain"
      style={{ flex: 1, width: "100%" }}
    />
  );
}
