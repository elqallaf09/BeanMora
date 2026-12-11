import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "./native";
import {
  Action,
  Icon,
  IconButton,
  Txt,
  colors,
  styles,
  useLabels,
  Language,
} from "./ui";
import { MemberAvatar } from "./MemberAvatar";
import { supabase } from "./client";
import { profileVisitors, type NamedViews } from "./core/member-social";
import { storyViewers } from "./core/community-social";
import { guestViews } from "./core/guest-views";

type ViewerPage = NamedViews & { guestCount: number; nextSignedOffset: number | null };

/** Story lists stay inside the story's existing modal. Both queries enforce owner access. */
export function ViewInsights({
  owner,
  target,
  kind,
  openMember,
  storyOpen,
  onOpenChange,
  buttonStyle,
}: {
  owner: string;
  target: string;
  kind: "profile" | "story";
  openMember?: (username: string) => void;
  storyOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  buttonStyle?: StyleProp<ViewStyle>;
}) {
  const L = useLabels();
  const ar = useContext(Language) === "ar";
  const isStory = kind === "story";
  const insets = useSafeAreaInsets();
  const [profileOpen, setProfileOpen] = useState(false),
    [result, setResult] = useState<ViewerPage | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const request = useRef(0);
  const open = isStory ? Boolean(storyOpen) : profileOpen;
  const setOpen = (value: boolean) => {
    if (isStory) onOpenChange?.(value);
    else setProfileOpen(value);
  };
  const close = () => setOpen(false);
  const dismissDrag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: event => event.preventDefault(),
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, g) => {
      if (g.dy > 40 && g.dy > Math.abs(g.dx)) onOpenChange?.(false);
    },
  }), [onOpenChange]);
  const load = useCallback(
    async (offset = 0) => {
      if (!supabase) return;
      const id = ++request.current;
      setBusy(true);
      setError("");
      try {
        const signed =
          kind === "profile"
            ? await profileVisitors(supabase, owner, offset)
            : await storyViewers(supabase, owner, target, offset);
        // Visitors without an account: no name, only when they came.
        const guests = offset
          ? { times: [] as string[], count: 0 }
          : await guestViews(supabase, kind, kind === "profile" ? owner : target).catch(() => ({ times: [] as string[], count: 0 }));
        const guestName = L("مستخدم غير مسجّل", "Visitor without an account", "未登録のユーザー");
        const guestRows = guests.times.map((viewed_at, i) => ({
          id: "guest-" + i, name: guestName, username: "", avatar_url: null, is_private: false, viewed_at,
        }));
        if (id === request.current)
          setResult((previous) => {
            const guestCount = offset ? previous?.guestCount ?? 0 : guests.count;
            const rows = new Map((offset ? previous?.rows ?? [] : []).map(row => [row.id, row]));
            for (const row of [...signed.rows, ...guestRows]) rows.set(row.id, row);
            return {
              count: signed.count + guestCount,
              guestCount,
              nextSignedOffset: offset + 50 < signed.count ? offset + 50 : null,
              rows: [...rows.values()].sort((a, b) => Date.parse(b.viewed_at) - Date.parse(a.viewed_at)),
            };
          });
      } catch {
        if (id === request.current)
          setError(
            L(
              "تعذّر تحميل المشاهدين. أعد المحاولة.",
              "Could not load viewers. Please retry.",
              "閲覧者を読み込めませんでした。再試行してください。",
            ),
          );
      } finally {
        if (id === request.current) setBusy(false);
      }
    },
    [kind, owner, target, L],
  );
  useEffect(() => {
    setProfileOpen(false);
    setResult(null);
    setError("");
    if (isStory) void load();
    return () => {
      request.current++;
    };
  }, [isStory, load]);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);
  const title =
    kind === "profile"
      ? L("من زار حسابي", "Profile visitors", "プロフィールの閲覧者")
      : L("مشاهدو القصة", "Story viewers", "ストーリーの閲覧者");
  const content = open ? (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 20,
          backgroundColor: "#0009",
          alignItems: "center",
          justifyContent: isStory ? "flex-end" : "center",
          padding: isStory ? 0 : 16,
        },
      ]}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        accessible={false}
        aria-hidden
        tabIndex={-1}
        onPress={close}
      />
      <View
        testID="view-insights-panel"
        accessibilityViewIsModal
        onAccessibilityEscape={close}
        style={{
          width: "100%",
          maxWidth: isStory ? 600 : 430,
          maxHeight: "80%",
          borderRadius: isStory ? 0 : 20,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          backgroundColor: colors.paper,
          padding: 18,
          paddingTop: isStory ? 0 : 18,
          paddingBottom: isStory ? Math.max(18, insets.bottom) : 18,
          gap: 12,
        }}
      >
        {isStory ? (
          <>
            <View
              {...dismissDrag.panHandlers}
              style={{ alignItems: "center", justifyContent: "center", minHeight: 44 }}
              testID="story-viewers-handle"
            >
              <View
                style={{
                  width: 38,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: colors.line,
                }}
              />
            </View>
            <View
              style={{
                direction: ar ? "rtl" : "ltr",
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Txt
                heading
                accessibilityRole="header"
                style={[styles.subtitle, { flexShrink: 1 }]}
              >
                {title}
              </Txt>
              <View
                testID="view-insights-count"
                style={{
                  minWidth: 32,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 14,
                  backgroundColor: colors.chip,
                }}
              >
                <Txt
                  style={{
                    textAlign: "center",
                    color: colors.teal,
                    fontWeight: "700",
                  }}
                >
                  {result?.count ?? "…"}
                </Txt>
              </View>
              <View style={{ flex: 1 }} />
              <IconButton
                name="close"
                label={L("إغلاق المشاهدين", "Close viewers", "閲覧者を閉じる")}
                onPress={close}
              />
            </View>
          </>
        ) : (
          <>
            <Txt heading style={styles.subtitle}>
              {title}
            </Txt>
            <View testID="view-insights-count">
              <Txt>
                {result
                  ? result.count + " " + L("مشاهد", "viewers", "人の閲覧者")
                  : L("جارٍ التحميل…", "Loading…", "読み込み中…")}
              </Txt>
            </View>
            <Txt style={styles.muted}>
              {L(
                "الزوّار خلال آخر 30 يوم، ومنهم من زار بدون حساب. يظهر آخر وقت للزيارة.",
                "Visitors from the last 30 days, including those without an account, with their latest visit.",
                "過去30日間にログインして閲覧したユーザーと最終閲覧日時。",
              )}
            </Txt>
          </>
        )}
        <ScrollView
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ gap: 10 }}
        >
          {isStory && busy && !result ? (
            <ActivityIndicator
              accessibilityLabel={L("جارٍ التحميل…", "Loading…", "読み込み中…")}
              color={colors.teal}
            />
          ) : null}
          {result?.rows.map((member) => (
            <Pressable
              key={member.id}
              accessibilityRole={openMember ? "button" : undefined}
              disabled={!openMember || !member.username}
              onPress={() => {
                close();
                openMember?.(member.username);
              }}
              style={{
                direction: ar ? "rtl" : "ltr",
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingVertical: 5,
              }}
            >
              <MemberAvatar
                name={member.name}
                url={member.avatar_url}
                size={42}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt numberOfLines={1} style={{ fontWeight: "700" }}>
                  {member.name}
                </Txt>
                {member.username ? (
                  <Txt numberOfLines={1} style={styles.muted}>
                    @{member.username}
                  </Txt>
                ) : (
                  <Txt numberOfLines={1} style={styles.muted}>
                    {isStory
                      ? L("شاهد قصتك بدون حساب", "Viewed your story without an account", "アカウントなしでストーリーを閲覧")
                      : L("زار ملفك بدون حساب", "Visited your profile without an account", "アカウントなしでプロフィールを閲覧")}
                  </Txt>
                )}
                {!isStory ? (
                  <Txt style={styles.muted}>
                    {new Date(member.viewed_at).toLocaleString(
                      L("ar-KW-u-nu-latn", "en", "ja"),
                    )}
                  </Txt>
                ) : null}
              </View>
              {isStory ? (
                <Txt style={[styles.muted, { fontSize: 12 }]}>
                  {new Date(member.viewed_at).toLocaleTimeString(
                    L("ar-KW-u-nu-latn", "en", "ja"),
                    { hour: "2-digit", minute: "2-digit" },
                  )}
                </Txt>
              ) : null}
            </Pressable>
          ))}
          {!busy && !error && result?.count === 0 ? (
            <View
              style={
                isStory
                  ? { alignItems: "center", paddingVertical: 22, gap: 12 }
                  : undefined
              }
            >
              {isStory ? (
                <View
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: 27,
                    backgroundColor: colors.chip,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="eye" size={26} color={colors.teal} />
                </View>
              ) : null}
              <Txt>
                {L(
                  "لا توجد مشاهدات مسجلة حتى الآن.",
                  "No recorded views yet.",
                  "まだ閲覧記録がありません。",
                )}
              </Txt>
            </View>
          ) : null}
          {result && result.nextSignedOffset !== null ? (
            <Action
              compact
              disabled={busy}
              title={L("عرض المزيد من المشاهدين", "More viewers", "さらに表示")}
              onPress={() => void load(result.nextSignedOffset!)}
            />
          ) : null}
        </ScrollView>
        {error ? (
          <Txt accessibilityRole="alert" style={styles.error}>
            {error}
          </Txt>
        ) : null}
        {isStory ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            accessibilityState={{ disabled: busy }}
            accessibilityLabel={L(
              "تحديث المشاهدين",
              "Refresh viewers",
              "閲覧者を更新",
            )}
            onPress={() => void load()}
            style={{
              alignSelf: "center",
              justifyContent: "center",
              minHeight: 44,
              paddingHorizontal: 16,
            }}
          >
            <Txt style={{ color: colors.teal, fontWeight: "700" }}>
              {busy
                ? L("جارٍ التحميل…", "Loading…", "読み込み中…")
                : L("تحديث المشاهدين", "Refresh viewers", "閲覧者を更新")}
            </Txt>
          </Pressable>
        ) : (
          <View style={{ gap: 8 }}>
            <Action
              compact
              disabled={busy}
              title={
                busy
                  ? L("جارٍ التحميل…", "Loading…", "読み込み中…")
                  : L("تحديث المشاهدين", "Refresh viewers", "閲覧者を更新")
              }
              onPress={() => void load()}
            />
            <Action
              compact
              selected
              title={L("إغلاق المشاهدين", "Close viewers", "閲覧者を閉じる")}
              onPress={close}
            />
          </View>
        )}
      </View>
    </View>
  ) : null;
  return (
    <>
      <Pressable
        testID={kind === "profile" ? "profile-visitors" : "story-view-count"}
        accessibilityRole="button"
        accessibilityLabel={
          kind === "profile"
            ? title
            : title + (result ? ` (${result.count})` : "")
        }
        accessibilityElementsHidden={open}
        importantForAccessibility={open ? "no-hide-descendants" : "auto"}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        onPress={() => setOpen(true)}
        style={[
          {
            minHeight: 44,
            minWidth: 44,
            direction: ar ? "rtl" : "ltr",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            paddingHorizontal: 8,
          },
          buttonStyle,
        ]}
      >
        <Icon
          name="eye"
          size={kind === "profile" ? 16 : 24}
          color={kind === "story" ? "#FFFFFF" : colors.teal}
        />
        {kind === "profile" ? (
          <Txt
            numberOfLines={1}
            style={{ fontSize: 12, lineHeight: 18, color: colors.teal }}
          >
            {title}
          </Txt>
        ) : null}
        {kind === "story" ? (
          <Txt style={{ color: "#FFFFFF" }}>{result ? result.count : "…"}</Txt>
        ) : null}
      </Pressable>
      {kind === "story" ? (
        content
      ) : (
        <Modal
          transparent
          visible={open}
          animationType="fade"
          onRequestClose={close}
        >
          {content}
        </Modal>
      )}
    </>
  );
}
