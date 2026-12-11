import { useContext, useEffect, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "./native";
import { supabase } from "./client";
import {
  useLabels,
  Action,
  Field,
  Icon,
  IconButton,
  Language,
  Txt,
  styles,
  colors,
  type IconName,
} from "./ui";
import { AvatarEditor } from "./AvatarEditor";
import { MemberAvatar } from "./MemberAvatar";
import { StoryAvatar } from "./StoryAvatar";
import { ProfileCover } from "./ProfileCover";
import { recordGuestView } from "./core/guest-views";
import { ViewInsights } from "./ViewInsights";
import { CommunityScreen } from "./CommunityScreen";
import { QuickAddSheet, type QuickAddKind } from "./QuickAddSheet";
import { ProfileSetup } from "./ProfileSetup";
import { MemberRecipeActivity } from "./MemberRecipeActivity";
import { PostLayoutSwitch, ProfilePostGrid } from "./ProfilePostGrid";
import type { CoffeeItem, RecipeItem } from "./data";
import { PillButton } from "./PillButton";
import { SelectionMenu } from "./SelectionMenu";
import { categoryLabel } from "./catalog";
import { catalogName, methodLabel } from "./localizedContent";
import { useContentMedia } from "./useContentMedia";
import { CatalogPhoto } from "./CatalogPhoto";
import { safeUrl } from "./guards";
import { accountCountryFlag, accountCountryName } from "./core/account-profile";
import {
} from "./core/member-contributions";
import {
  memberDirectory,
  memberProfile,
  recordProfileVisit,
  ownMemberProfile,
  updateMemberProfile,
  changeMemberFollow,
  decideMemberRequest,
  type MemberIdentity,
  type MemberProfileData,
} from "./core/member-social";

export function MemberDirectory({
  open,
}: {
  open: (username: string) => void;
}) {
  const ar = useContext(Language) === "ar";
  const L = useLabels();
  const [query, setQuery] = useState(""),
    [rows, setRows] = useState<MemberIdentity[]>([]),
    [offset, setOffset] = useState(0),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [revision, setRevision] = useState(0),
    [more, setMore] = useState(false);
  useEffect(() => {
    let active = true;
    setBusy(true);
    setFailed(false);
    const timer = setTimeout(() => {
      if (!supabase) {
        setFailed(true);
        setBusy(false);
        return;
      }
      void memberDirectory(supabase, query, offset)
        .then((data) => {
          if (active) {
            setRows((previous) => (offset ? [...previous, ...data] : data));
            setMore(data.length === 24);
          }
        })
        .catch(() => {
          if (active) setFailed(true);
        })
        .finally(() => {
          if (active) setBusy(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, offset, revision]);
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        padding: 18,
        gap: 14,
        width: "100%",
        maxWidth: 780,
        alignSelf: "center",
      }}
    >
      <Txt heading style={styles.title}>
        {L("حسابات BeanMora", "BeanMora accounts")}
      </Txt>
      <Field
        label={L("ابحث بالاسم أو اسم المستخدم", "Search by name or username")}
        value={query}
        onChangeText={(v) => {
          setRows([]);
          setOffset(0);
          setQuery(v);
        }}
        autoCapitalize="none"
      />
      {rows.map((p) => (
        <MemberLink key={p.id} member={p} open={open} />
      ))}
      {failed ? (
        <Action
          title={L("إعادة تحميل الحسابات", "Retry accounts")}
          onPress={() => setRevision((n) => n + 1)}
        />
      ) : !busy && !rows.length ? (
        <Txt>{L("لا توجد حسابات مطابقة.", "No matching accounts.")}</Txt>
      ) : null}
      {busy ? (
        <Txt>{L("جارٍ التحميل…", "Loading…")}</Txt>
      ) : more ? (
        <Action
          title={L("حسابات إضافية", "More accounts")}
          onPress={() => setOffset((n) => n + 24)}
        />
      ) : null}
    </ScrollView>
  );
}
function MemberLink({
  member,
  open,
}: {
  member: MemberIdentity;
  open: (username: string) => void;
}) {
  const ar = useContext(Language) === "ar";
  const L = useLabels();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={member.name + " @" + member.username}
      onPress={() => open(member.username)}
      style={[
        styles.card,
        {
          padding: 15,
          gap: 12,
          flexDirection: ar ? "row-reverse" : "row",
          alignItems: "center",
        },
      ]}
    >
      <MemberAvatar name={member.name} url={member.avatar_url} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt style={{ fontWeight: "700" }}>{member.name}</Txt>
        <Txt style={styles.muted}>
          @{member.username} ·{" "}
          {member.is_private
            ? L("حساب خاص", "Private account")
            : L("حساب عام", "Public account")}
        </Txt>
      </View>
      <Icon name="arrow" size={18} color={colors.muted} />
    </Pressable>
  );
}
function CollectionPhoto({
  url,
  status,
  permission,
  name,
  bean = false,
  large = false,
  tile,
}: {
  url?: string | null;
  status?: string | null;
  permission?: string | null;
  name: string;
  bean?: boolean;
  large?: boolean;
  tile?: number;
}) {
  const allowed = status === "rights_confirmed" && Boolean(permission?.trim());
  const resolved = useContentMedia(allowed ? (url ?? null) : null);
  return (
    <View style={{ width: tile ?? (large ? 180 : 88), flexShrink: 0 }}>
      <CatalogPhoto
        uri={safeUrl(resolved)}
        height={tile ?? (large ? 168 : 88)}
        icon={bean ? "bean" : "gear"}
        alt={name}
        plain={tile !== undefined}
      />
    </View>
  );
}
type Props = {
  userId: string | null;
  username?: string;
  refreshKey?: number;
  openMember: (username: string) => void;
  openItem: (
    kind: "recipe" | "bean" | "product" | "equipment",
    id: string,
  ) => void;
  manage: (kind: "bags" | "equipment" | "recipes") => void;
  login: () => void;
  messages?: (member?: MemberIdentity) => void;
  shareDirect?: (id: string) => void;
  recipes?: RecipeItem[];
  coffees?: CoffeeItem[];
  openRoast?: (id?: string) => void;
};
export function MemberProfile({
  userId,
  username,
  refreshKey = 0,
  openMember,
  openItem,
  manage,
  login,
  messages,
  shareDirect,
  recipes = [],
  coffees = [],
  openRoast,
}: Props) {
  const locale = useContext(Language),
    ar = locale === "ar";
  const L = useLabels();
  const { width } = useWindowDimensions();
  const [data, setData] = useState<MemberProfileData | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0),
    // A phone opens on the posts grid, like Instagram; wider screens keep the collection first.
    [tab, setTab] = useState(width >= 700 ? "equipment" : "posts"),
    [editing, setEditing] = useState(false);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [quickAdd, setQuickAdd] = useState<QuickAddKind | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const [postGrid, setPostGrid] = useState(true);
  const [gridPost, setGridPost] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState({
    name: "",
    username: "",
    bio: "",
    is_private: false,
    share_collection: false,
    hide_followers: false,
    hide_following: false,
  });
  useEffect(() => {
    let active = true;
    setData(null);
    setLoading(true);
    setError("");
    if (!supabase || (!username && !userId)) {
      setLoading(false);
      return;
    }
    const db = supabase;
    void (async () => {
      const next = username === undefined
        ? await ownMemberProfile(db, userId!)
        : await memberProfile(db, username);
      if (active) {
        setData(next);
        if (next)
          setDraft({
            name: next.profile.name,
            username: next.profile.username,
            bio: next.profile.bio ?? "",
            is_private: next.profile.is_private,
            share_collection: next.profile.share_collection ?? false,
            hide_followers: next.profile.hide_followers ?? false,
            hide_following: next.profile.hide_following ?? false,
          });
      }
    })()
      .catch(() => {
        if (active)
          setError(L("تعذّر تحميل الملف.", "Could not load profile."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [username, userId, revision, ar, refreshKey]);
  const visited = useRef(new Set<string>());
  useEffect(() => {
    if (!supabase || !data?.can_view || data.is_owner) return;
    if (!userId) {
      // A visitor without an account still counts, without a name.
      const guest = "guest:" + data.profile.id;
      if (visited.current.has(guest)) return;
      visited.current.add(guest);
      void recordGuestView(supabase, "profile", data.profile.id).catch(() => visited.current.delete(guest));
      return;
    }
    const key = userId + ":" + data.profile.id;
    if (visited.current.has(key)) return;
    visited.current.add(key);
    void recordProfileVisit(supabase, data.profile.id).catch(() =>
      visited.current.delete(key),
    );
  }, [userId, data?.profile.id, data?.can_view, data?.is_owner]);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setError(
        code === "USERNAME_TAKEN"
          ? L(
              "اسم المستخدم مستخدم؛ اختر اسمًا آخر.",
              "Username is taken. Choose another.",
            )
          : code === "PROFILE_FIELDS"
            ? L(
                "أدخل اسمًا من حرفين واسم مستخدم من ٣ إلى ٣٠ حرفًا إنجليزيًا صغيرًا أو رقمًا أو شرطة سفلية.",
                "Use a name of at least 2 characters and a username of 3–30 lowercase letters, numbers or underscores.",
              )
            : L(
                "تعذّر تأكيد العملية. تحقق من الاتصال وأعد المحاولة.",
                "Could not confirm the action. Check your connection and retry.",
              ),
      );
    } finally {
      setBusy(false);
    }
  };
  if (loading) return <Txt>{L("جارٍ تحميل الملف…", "Loading profile…")}</Txt>;
  if (!data)
    return (
      <View style={{ gap: 12 }}>
        <Txt>{error || L("لم يُعثر على الحساب.", "Account not found.")}</Txt>
        <Action
          title={L("إعادة المحاولة", "Retry profile")}
          onPress={() => setRevision((n) => n + 1)}
        />
      </View>
    );
  const { profile: p } = data,
    own = data.is_owner;
  const cancelEdit = () => {
    if (busy) return;
    setDraft({
      name: p.name,
      username: p.username,
      bio: p.bio ?? "",
      is_private: p.is_private,
      share_collection: p.share_collection ?? false,
      hide_followers: p.hide_followers ?? false,
      hide_following: p.hide_following ?? false,
    });
    setEditing(false);
    setError("");
  };
  const sections = [
    ["equipment", "المعدات", "Equipment"],
    ["beans", "البن", "Coffee"],
    ["recipes", "الوصفات", "Recipes"],
    ["posts", "منشوراتي", "Posts"],
    ["favorites", "الوصفات المفضلة", "Favorite recipes"],
    ["comments", "التعليقات", "Comments"],
  ];
  const sectionCounts: Record<string, number | undefined> = {
    equipment: data.equipment?.length ?? 0,
    beans: data.beans?.length ?? 0,
    recipes: data.recipes?.length ?? 0,
  };
  const wide = width >= 700;
  const sectionIcons: Record<string, "gear" | "bean" | "espresso" | "story" | "heart" | "comment"> = { equipment: "gear", beans: "bean", recipes: "espresso", posts: "story", favorites: "heart", comments: "comment" };
  // On a phone, equipment and coffee show as three square tiles a row, like a photo grid.
  const tileSize = !wide && gridWidth ? Math.floor((gridWidth - 12) / 3) : undefined;
  const tileRow = { flexDirection: ar ? "row-reverse" : "row", flexWrap: "wrap", gap: 6, rowGap: 12 } as const;
  const avatarSize = wide ? 112 : 80;
  const extraSections = sections.slice(4);
  const selectedExtra = extraSections.find((section) => section[0] === tab);
  const selectSection = (key: string) => {
    setTab(key);
    setEditing(false);
  };
  const insights = own && userId ? (
    <ViewInsights
                kind="profile"
                owner={userId}
                target={p.id}
                openMember={openMember}
                buttonStyle={wide ? (ar ? { marginRight: "auto" } : { marginLeft: "auto" }) : undefined}
              />
  ) : null;
  const headerActions = (
            <View
              testID="profile-header-actions"
              style={{
                maxWidth: wide ? "60%" : "100%",
                // A bounded row is required by native Yoga: an unbounded
                // flex child can otherwise grow to the avatar's height.
                height: 44,
                marginBottom: wide ? 6 : 0,
                // On a phone the button fills the row beside the visitors link.
                flexGrow: wide ? 0 : 1,
                flexShrink: wide ? 0 : 1,
                flexBasis: wide ? "auto" : 0,
                minWidth: 0,
                flexDirection: ar ? "row-reverse" : "row",
                alignItems: "center",
              }}
            >
              {own ? (
                <Pressable
                  testID="profile-edit-action"
                  accessibilityRole="button"
                  accessibilityLabel={L("تعديل الملف", "Edit profile")}
                  accessibilityState={{ expanded: editing, disabled: busy }}
                  style={({ pressed }) => ({
                    height: 44,
                    minHeight: 44,
                    maxHeight: 44,
                    maxWidth: wide ? 176 : undefined,
                    flexGrow: wide ? 0 : 1,
                    flexShrink: 1,
                    flexDirection: ar ? "row-reverse" : "row",
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 14,
                    gap: 8,
                    borderRadius: 12,
                    backgroundColor: colors.teal,
                    opacity: busy ? 0.45 : pressed ? 0.8 : 1,
                  })}
                  disabled={busy}
                  onPress={() => {
                    setEditing((v) => !v);
                    setNotice("");
                  }}
                >
                  <Icon name="edit" size={16} color="#FFFFFF" />
                  <Txt numberOfLines={1} style={{ color: "#FFFFFF", fontSize: 13, lineHeight: 20, fontWeight: "600", flexShrink: 1 }}>
                    {L("تعديل الملف", "Edit profile")}
                  </Txt>
                </Pressable>
              ) : (
                <ProfileAction
                  selected
                  disabled={busy}
                  title={
                    data.relationship === "accepted"
                      ? L("إلغاء المتابعة", "Unfollow")
                      : data.relationship === "pending"
                        ? L("إلغاء طلب المتابعة", "Cancel follow request")
                        : L("متابعة", "Follow")
                  }
                  onPress={() => {
                    if (!userId) {
                      login();
                      return;
                    }
                    void run(async () => {
                      await changeMemberFollow(
                        supabase!,
                        userId,
                        p.id,
                        data.relationship,
                      );
                      setRevision((n) => n + 1);
                    });
                  }}
                />
              )}
            </View>
  );
  const socialSummary = (
          <View
            testID="profile-social-summary"
            style={{
              flexDirection: ar ? "row-reverse" : "row",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
              // On a phone the counts sit beside the photo, like Instagram.
              ...(wide
                ? { borderTopWidth: 1, borderColor: colors.line, paddingTop: 4 }
                : { flex: 1, justifyContent: "space-around", marginBottom: 2 }),
            }}
          >
            {!wide ? <PostCount authorId={p.id} own={own} selected={tab === "posts"} onPress={() => selectSection("posts")} /> : null}
            <ProfileCount
              stacked={!wide}
              count={data.follower_count}
              label={L("متابع", "followers")}
              selected={tab === "followers"}
              onPress={() => selectSection("followers")}
              disabled={data.can_view_followers === false}
            />
            <ProfileCount
              stacked={!wide}
              count={data.following_count}
              label={L("أتابع", "following")}
              selected={tab === "following"}
              onPress={() => selectSection("following")}
              disabled={data.can_view_following === false}
            />
            {wide ? insights : null}
          </View>
  );
  return (
    <View style={{ gap: 16 }} testID="member-profile">
      <View testID="profile-identity" style={{ gap: 8 }}>
        <ProfileCover compact={!wide} />
        <View style={{ paddingHorizontal: wide ? 20 : 10, gap: 12 }}>
          <View
            style={{
              marginTop: wide ? -52 : -32,
              flexDirection: ar ? "row-reverse" : "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            {own && userId ? (
              <AvatarEditor
                key={userId}
                owner={userId}
                name={p.name}
                url={p.avatar_url}
                size={avatarSize}
                saved={(url) => {
                  setData((current) =>
                    current
                      ? {
                          ...current,
                          profile: { ...current.profile, avatar_url: url },
                        }
                      : current,
                  );
                  setNotice(
                    L("تم حفظ الصورة الشخصية.", "Profile photo saved."),
                  );
                }}
              />
            ) : (
              <View
                style={{
                  borderWidth: 4,
                  borderColor: colors.cream,
                  borderRadius: avatarSize / 2 + 4,
                }}
              >
                <StoryAvatar
                  member={p}
                  owner={userId}
                  size={avatarSize}
                />
              </View>
            )}
            {wide ? headerActions : socialSummary}
          </View>
          {messages && !own ? (
            <View style={{ alignSelf: ar ? "flex-end" : "flex-start" }}>
              <IconButton
                name="inbox"
                label={L("رسالة خاصة", "Direct message")}
                onPress={() => {
                  if (!userId) login();
                  else messages(own ? undefined : p);
                }}
              />
            </View>
          ) : null}
          <View
            style={{
              gap: 4,
              minWidth: 0,
              marginTop: wide ? -58 : 0,
              ...(wide
                ? ar
                  ? { marginRight: avatarSize + 24, marginLeft: 260 }
                  : { marginLeft: avatarSize + 24, marginRight: 260 }
                : {}),
            }}
          >
            <Txt
              heading
              numberOfLines={2}
              style={{
                fontSize: wide ? 26 : 22,
                lineHeight: wide ? 34 : 30,
                fontWeight: "700",
              }}
            >
              {p.name}
            </Txt>
            <View
              style={{
                flexDirection: ar ? "row-reverse" : "row",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <Pressable
                accessibilityRole={own ? "button" : undefined}
                accessibilityLabel={
                  own ? L("تغيير اسم المستخدم", "Change username") : undefined
                }
                disabled={!own || busy}
                onPress={() => {
                  setEditing(true);
                  setNotice("");
                }}
                style={{
                  minHeight: 44,
                  justifyContent: "center",
                  minWidth: 0,
                  maxWidth: "100%",
                }}
              >
                <Txt
                  numberOfLines={1}
                  style={{
                    fontWeight: "700",
                    color: colors.teal,
                    writingDirection: "ltr",
                  }}
                >
                  @{p.username}
                </Txt>
              </Pressable>
              {accountCountryFlag(p.country) ? (
                <View
                  testID="profile-country-flag"
                  accessible
                  accessibilityLabel={accountCountryName(p.country, locale)}
                >
                  <Txt style={{ fontSize: 20 }}>
                    {accountCountryFlag(p.country)}
                  </Txt>
                </View>
              ) : null}
              <View
                style={{
                  flexDirection: ar ? "row-reverse" : "row",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <Icon
                  name={p.is_private ? "lock" : "globe"}
                  size={14}
                  color={colors.muted}
                />
                <Txt style={styles.muted}>
                  {p.is_private
                    ? L("حساب خاص", "Private account")
                    : L("حساب عام", "Public account")}
                </Txt>
              </View>
            </View>
            <View testID="profile-bio" style={{ gap: 4 }}>
              {p.bio ? (
                <>
                  <Txt numberOfLines={bioExpanded ? undefined : 3}>{p.bio}</Txt>
                  {p.bio.length > 160 || p.bio.includes("\n") ? (
                    <Action
                      compact
                      title={
                        bioExpanded
                          ? L("عرض أقل", "Show less")
                          : L("عرض النبذة كاملة", "Show full bio")
                      }
                      onPress={() => setBioExpanded((v) => !v)}
                    />
                  ) : null}
                </>
              ) : null}
            </View>
          </View>
          {wide ? socialSummary : (
            <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 8 }}>
              {headerActions}
              {insights}
            </View>
          )}
        </View>
      </View>
      {own && userId ? (
        <ProfileSetup
          steps={[
            { key: "equipment", done: (data.equipment?.length ?? 0) > 0, label: L("مطحنتك ومعداتك", "Your grinder and gear"), onPress: () => setQuickAdd("equipment") },
            { key: "beans", done: (data.beans?.length ?? 0) > 0, label: L("البن اللي عندك", "The coffee you have"), onPress: () => setQuickAdd("bean") },
          ]}
        />
      ) : null}
      {quickAdd && userId ? (
        <QuickAddSheet
          userId={userId}
          coffees={coffees}
          initial={quickAdd}
          close={() => setQuickAdd(null)}
          changed={() => setRevision((n) => n + 1)}
          manage={(kind) => { setQuickAdd(null); manage(kind === "equipment" ? "equipment" : "bags"); }}
        />
      ) : null}
      {notice ? (
        <View accessibilityLiveRegion="polite">
          <Txt style={styles.success}>{notice}</Txt>
        </View>
      ) : null}
      {error ? (
        <Txt accessibilityRole="alert" style={styles.error}>
          {error}
        </Txt>
      ) : null}
      {own && editing ? (
        <Modal transparent visible animationType="slide" onRequestClose={cancelEdit}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={{ flex: 1, backgroundColor: "#201A1570", justifyContent: wide ? "center" : "flex-end", alignItems: "center", padding: wide ? 20 : 0 }}
          >
            <View
              testID="profile-editor"
              accessibilityViewIsModal
              style={{ width: "100%", maxWidth: 560, maxHeight: "94%", backgroundColor: colors.cream, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: wide ? 24 : 0, borderBottomRightRadius: wide ? 24 : 0, overflow: "hidden" }}
            >
              <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line }}>
                <Txt heading style={{ flex: 1, fontSize: 19, lineHeight: 28 }}>
                  {L("تعديل الملف", "Edit profile")}
                </Txt>
                <Action compact title={L("إلغاء التعديل", "Cancel editing")} disabled={busy} onPress={cancelEdit} />
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18 }}>
                <View style={{ gap: 12 }}>
                  <Txt style={editStyle.section}>{L("معلوماتك", "About you")}</Txt>
              <Field
                label={L("الاسم", "Name")}
                value={draft.name}
                onChangeText={(name) => setDraft((v) => ({ ...v, name }))}
                maxLength={100}
                editable={!busy}
              />
              <Field
                label={L("اسم المستخدم", "Username")}
                value={draft.username}
                onChangeText={(username) => setDraft((v) => ({ ...v, username }))}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={30}
                editable={!busy}
              />
              <Txt style={styles.muted}>
                {L(
                  "من 3 إلى 30 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية. يظهر اسم المستخدم في ملفك وبحث BeanMora.",
                  "3–30 letters, numbers or underscores. Your username appears on your profile and in BeanMora search.",
                )}
              </Txt>
              <Field
                label={L("نبذة عني", "Bio")}
                value={draft.bio}
                onChangeText={(bio) => setDraft((v) => ({ ...v, bio }))}
                multiline
                maxLength={2000}
                editable={!busy}
                placeholder={L(
                  "عرّف بنفسك واهتماماتك بالقهوة…",
                  "Tell us about yourself and your coffee interests…",
                  "あなた自身やコーヒーの好みを紹介しましょう…",
                )}
                style={{ minHeight: 96, textAlignVertical: "top" }}
              />
              <Txt style={styles.muted}>{draft.bio.length} / 2000</Txt>
                </View>
                <View style={{ gap: 12 }}>
                  <Txt style={editStyle.section}>{L("من يشوف ملفك", "Who can see your profile")}</Txt>
                  <View accessibilityRole="radiogroup" style={{ flexDirection: ar ? "row-reverse" : "row", gap: 10 }}>
                    {([[false, L("عام", "Public"), L("أي عضو يشوف محتوى ملفك", "Any member can see your profile"), "globe"], [true, L("خاص", "Private"), L("المتابعون المقبولون فقط", "Approved followers only"), "lock"]] as const).map(([value, title, note, icon]) => {
                      const on = draft.is_private === value;
                      return (
                        <Pressable
                          key={title}
                          accessibilityRole="button"
                          accessibilityLabel={title}
                          accessibilityState={{ selected: on, disabled: busy }}
                          aria-pressed={on}
                          disabled={busy}
                          onPress={() => setDraft((v) => ({ ...v, is_private: value }))}
                          style={{ flex: 1, minHeight: 84, padding: 12, gap: 6, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? colors.teal : colors.line, backgroundColor: on ? colors.chip : colors.paper }}
                        >
                          <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 8 }}>
                            <Icon name={icon} size={18} color={colors.teal} />
                            <Txt style={{ flex: 1, fontWeight: "700", fontSize: 16 }}>{title}</Txt>
                            <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.teal, alignItems: "center", justifyContent: "center" }}>
                              {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.teal }} /> : null}
                            </View>
                          </View>
                          <Txt style={[styles.muted, { fontSize: 12, lineHeight: 18 }]}>{note}</Txt>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Txt style={[styles.muted, { fontSize: 12, lineHeight: 19 }]}>
                    {L(
                      "الاسم واسم المستخدم ظاهران في البحث. الحساب الخاص يعرض محتوى ملفك للمتابعين المقبولين فقط.",
                      "Name and username remain searchable. Private profile content is visible only to approved followers.",
                    )}
                  </Txt>
                </View>
                <View style={{ gap: 4 }}>
                  <Txt style={editStyle.section}>{L("ما يظهر للآخرين", "What others can see")}</Txt>
                  <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.paper, paddingHorizontal: 12 }}>
                    {([
                      ["hide_followers", L("إخفاء المتابعين", "Hide followers", "フォロワーを非表示"), L("إخفاء المتابعين", "Hide followers", "フォロワーを非表示"), L("قائمة متابعيك وعددهم لك وحدك", "Only you see who follows you and how many")],
                      ["hide_following", L("إخفاء من أتابع", "Hide following", "フォロー中を非表示"), L("إخفاء من أتابع", "Hide following", "フォロー中を非表示"), L("قائمة من تتابعهم وعددهم لك وحدك", "Only you see who you follow and how many")],
                      ["share_collection", L("مشاركة معداتي والبن والمفضلة", "Share equipment, coffee and favorites"), L("عرض معداتي والبن والمفضلة", "Show my equipment, coffee and favorites"), L("لمن يستطيع مشاهدة ملفك", "To people who can view your profile")],
                    ] as const).map(([key, label, title, note], index) => (
                      <Pressable
                        key={key}
                        accessibilityRole="checkbox"
                        accessibilityLabel={label}
                        accessibilityState={{ checked: draft[key], disabled: busy }}
                        aria-checked={draft[key]}
                        disabled={busy}
                        onPress={() => setDraft((v) => ({ ...v, [key]: !v[key] }))}
                        style={{ minHeight: 60, paddingVertical: 10, flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 12, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Txt style={{ fontWeight: "700" }}>{title}</Txt>
                          <Txt style={[styles.muted, { fontSize: 12, lineHeight: 18 }]}>{note}</Txt>
                        </View>
                        <View style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: draft[key] ? colors.teal : colors.line, alignItems: draft[key] === ar ? "flex-start" : "flex-end" }}>
                          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#FFFFFF" }} />
                        </View>
                      </Pressable>
                    ))}
                  </View>
                  <Txt style={[styles.muted, { fontSize: 12, lineHeight: 19, marginTop: 6 }]}>
                    {L(
                      "القائمة المخفية وعددها يظهران لك وحدك، حتى عن المتابعين المقبولين.",
                      "A hidden list and its count are visible only to you, including for approved followers.",
                      "非表示の一覧と人数は、承認済みフォロワーも含め、あなた以外には表示されません。",
                    )}
                  </Txt>
                </View>
              </ScrollView>
              <View style={{ padding: 14, gap: 8, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.cream }}>
                {error ? (
                  <Txt accessibilityRole="alert" style={styles.error}>
                    {error}
                  </Txt>
                ) : null}
                <Action
                  variant="primary"
                  disabled={busy}
                  title={busy ? L("جارٍ الحفظ…", "Saving…") : L("حفظ الملف", "Save profile")}
                  accessibilityLabel={L("حفظ الملف", "Save profile")}
                  onPress={() =>
                    void run(async () => {
                      const handle = await updateMemberProfile(
                        supabase!,
                        userId!,
                        draft,
                      );
                      setEditing(false);
                      setNotice(
                        L(
                          "تم تحديث الاسم واسم المستخدم وإعدادات الملف.",
                          "Name, username and profile settings updated.",
                        ),
                      );
                      if (username && handle !== username) openMember(handle);
                      else setRevision((n) => n + 1);
                    })
                  }
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
      {own && (data.requests?.length ?? 0) > 0 ? (
        <View style={{ gap: 9 }}>
          <Txt heading>{L("طلبات المتابعة", "Follow requests")}</Txt>
          {data.requests!.map((r) => (
            <View key={r.id} style={styles.card}>
              <MemberLink member={r} open={openMember} />
              <View style={styles.row}>
                <Action
                  title={L("قبول", "Accept")}
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await decideMemberRequest(
                        supabase!,
                        userId!,
                        r.request_id!,
                        true,
                      );
                      setRevision((n) => n + 1);
                    })
                  }
                />
                <Action
                  title={L("رفض", "Decline")}
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await decideMemberRequest(
                        supabase!,
                        userId!,
                        r.request_id!,
                        false,
                      );
                      setRevision((n) => n + 1);
                    })
                  }
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {!data.can_view ? (
        <Txt>
          {L(
            "هذا الحساب خاص. أرسل طلب متابعة لعرض تفاصيله بعد الموافقة.",
            "This account is private. Request to follow to view details after approval.",
          )}
        </Txt>
      ) : (
        <>
          <View onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)} />
          {wide ? (
            <View
              testID="profile-sections"
              style={{
                flexDirection: ar ? "row-reverse" : "row",
                alignItems: "stretch",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              {sections.map((section, index) => (
                <PillButton
                  key={section[0]}
                  compact
                  title={L(section[1], section[2])}
                  count={sectionCounts[section[0]]}
                  labelLines={2}
                  style={
                    wide
                      ? { flexBasis: "23%", flexGrow: 1 }
                      : { width: "48%", flexGrow: 1 }
                  }
                  icon={
                    (
                      [
                        "gear",
                        "bean",
                        "espresso",
                        "story",
                        "heart",
                        "comment",
                        "eye",
                        "user",
                        "user",
                      ] as const
                    )[index]
                  }
                  selected={tab === section[0]}
                  onPress={() => selectSection(section[0])}
                />
              ))}
            </View>
          ) : (
            <View testID="profile-sections" style={{ flexDirection: ar ? "row-reverse" : "row" }}>
              {[...sections].sort((a, b) => Number(b[0] === "posts") - Number(a[0] === "posts")).map((section) => {
                const selected = tab === section[0];
                const count = sectionCounts[section[0]];
                return (
                  <Pressable
                    key={section[0]}
                    accessibilityRole="button"
                    accessibilityLabel={L(section[1], section[2])}
                    accessibilityState={{ selected }}
                    {...(Platform.OS === "web" ? { "aria-pressed": selected } : {})}
                    onPress={() => selectSection(section[0])}
                    style={{ flex: 1, minHeight: 48, flexDirection: ar ? "row-reverse" : "row", alignItems: "center", justifyContent: "center", gap: 4, borderBottomWidth: selected ? 2 : 1, borderColor: selected ? colors.ink : colors.line }}
                  >
                    <Icon name={sectionIcons[section[0]] ?? "user"} size={21} color={selected ? colors.ink : colors.muted} />
                    {count !== undefined ? <Txt style={{ fontSize: 12, fontWeight: "700", color: selected ? colors.ink : colors.muted, writingDirection: "ltr" }}>{count}</Txt> : null}
                  </Pressable>
                );
              })}
            </View>
          )}
          {selectedExtra || tab === "followers" || tab === "following" ? (
            <Txt heading style={styles.subtitle}>
              {selectedExtra
                ? L(selectedExtra[1], selectedExtra[2])
                : tab === "followers"
                  ? L("المتابعون", "Followers", "フォロワー")
                  : L("أتابع", "Following", "フォロー中")}
            </Txt>
          ) : null}
          {tab === "posts" ? (
            <PostLayoutSwitch grid={postGrid} setGrid={(grid) => { setGridPost(null); setPostGrid(grid); }} />
          ) : null}
          {tab === "posts" && postGrid && !gridPost ? (
            <ProfilePostGrid authorId={p.id} userId={userId} open={setGridPost} name={[p.name, p.username].filter(Boolean).join(" ")} login={login} />
          ) : null}
          {tab === "posts" && postGrid && gridPost ? (
            <PillButton
              compact
              icon="back"
              title={L("رجوع إلى الشبكة", "Back to grid", "グリッドに戻る")}
              onPress={() => setGridPost(null)}
            />
          ) : null}
          {tab === "posts" && (!postGrid || gridPost) ? (
            <CommunityScreen
              key={p.id + (gridPost ?? "")}
              postId={postGrid ? gridPost : null}
              embedded
              authorId={p.id}
              userId={userId}
              recipes={recipes}
              coffees={coffees}
              login={login}
              brew={() => manage("recipes")}
              browse={() => manage("recipes")}
              openRecipe={(r) => openItem("recipe", r.id)}
              openCoffee={(c) => openItem(c.kind, c.beanId ?? c.id)}
              roast={(id) => openRoast?.(id)}
              tools={() => manage("equipment")}
              members={() => setTab("following")}
              openMember={openMember}
              shareDirect={shareDirect}
            />
          ) : null}
          {tab === "equipment" ? (
            <View style={{ gap: 14 }}>
              <View
                testID="profile-collection"
                style={{
                  flexDirection: wide ? (ar ? "row-reverse" : "row") : "column",
                  gap: 14,
                }}
              >
                <View style={wide ? { flex: 1, minWidth: 0, gap: 12 } : tileRow}>
                  {data.equipment?.map((e) => (
                    <CollectionCard
                      key={e.id}
                      tile={tileSize}
                      name={
                        ar ? e.name_ar || catalogName(e.name, "ar") : e.name
                      }
                      subtitle={categoryLabel(e.category, locale)}
                      note={L(e.operation?.[0] ?? '', e.operation?.[1] ?? '')}
                      url={e.image_url}
                      status={e.image_usage_status}
                      permission={e.image_permission_ref}
                      large={wide}
                      onPress={() => {
                        if (e.equipment_model_id)
                          openItem("equipment", e.equipment_model_id);
                        else if (own) manage("equipment");
                      }}
                      manage={own ? () => manage("equipment") : undefined}
                    />
                  ))}
                  {!data.equipment?.length ? <Empty ar={ar} /> : null}
                </View>
                {wide && data.beans?.[0] ? (
                  <View
                    testID="profile-bean-preview"
                    style={{ flex: 0.62, minWidth: 0, gap: 8 }}
                  >
                    <CollectionCard
                      bean
                      large={width >= 1100}
                      name={
                        ar
                          ? data.beans[0].name_ar ||
                            catalogName(data.beans[0].name_en, "ar")
                          : data.beans[0].name_en || data.beans[0].name_ar
                      }
                      subtitle={L("من أكياس البن", "From my coffee bags")}
                      url={data.beans[0].image_url}
                      status={data.beans[0].image_usage_status}
                      permission={data.beans[0].image_permission_ref}
                      onPress={() =>
                        openItem(data.beans![0].kind, data.beans![0].coffee_id)
                      }
                      manage={own ? () => manage("bags") : undefined}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={L("عرض كل البن", "View all coffee")}
                      onPress={() => selectSection("beans")}
                      style={{ minHeight: 44, justifyContent: "center" }}
                    >
                      <Txt style={{ color: colors.teal, fontSize: 13 }}>
                        {L("عرض كل البن", "View all coffee")}
                      </Txt>
                    </Pressable>
                  </View>
                ) : null}
              </View>
              {own ? (
                <ProfileAction
                  title={L("إضافة معدة", "Add equipment")}
                  variant="primary"
                  icon="plus"
                  onPress={() => setQuickAdd("equipment")}
                />
              ) : null}
            </View>
          ) : null}
          {tab === "beans" ? (
            <View style={{ gap: 10 }}>
              <View style={wide ? { gap: 10 } : tileRow}>
              {data.beans?.map((b) => (
                <CollectionCard
                  key={b.id}
                  tile={tileSize}
                  bean
                  name={
                    ar
                      ? b.name_ar || catalogName(b.name_en, "ar")
                      : b.name_en || b.name_ar
                  }
                  url={b.image_url}
                  status={b.image_usage_status}
                  permission={b.image_permission_ref}
                  large={wide}
                  onPress={() => openItem(b.kind, b.coffee_id)}
                  manage={own ? () => manage("bags") : undefined}
                />
              ))}
              </View>
              {!data.beans?.length ? <Empty ar={ar} /> : null}
              {own ? (
                <ProfileAction
                  title={L("إضافة بن", "Add coffee")}
                  variant="primary"
                  icon="plus"
                  onPress={() => setQuickAdd("bean")}
                />
              ) : null}
              {own ? (
                <ProfileAction
                  title={L("إدارة أكياسي", "Manage my bags")}
                  icon="bean"
                  onPress={() => manage("bags")}
                />
              ) : null}
            </View>
          ) : null}
          {tab === "recipes" || tab === "favorites" ? (
            <View style={{ gap: 10 }}>
              {tab === "recipes" ? (
                <MemberRecipeActivity memberId={p.id} open={(id) => openItem("recipe", id)} />
              ) : null}
              {own && tab === "recipes" ? (
                <ProfileAction
                  title={L("إضافة وصفة", "Add recipe")}
                  variant="primary"
                  icon="plus"
                  onPress={() => manage("recipes")}
                />
              ) : null}
              {(tab === "recipes" ? data.recipes : data.favorites)?.map((r) => (
                <View key={r.id} style={[styles.card, { padding: 12 }]}>
                  <Action
                    title={
                      ar ? r.title_ar || catalogName(r.title, "ar") : r.title
                    }
                    onPress={() => openItem("recipe", r.id)}
                  />
                  <Txt style={styles.muted}>
                    {methodLabel(r.brew_method, locale)}
                    {r.visibility && r.visibility !== "public"
                      ? " · " + L("خاصة", "Private")
                      : ""}
                  </Txt>
                </View>
              ))}
              {!(tab === "recipes" ? data.recipes : data.favorites)?.length ? (
                <Empty ar={ar} />
              ) : null}
            </View>
          ) : null}
          {tab === "comments" ? (
            <View style={{ gap: 12 }}>
              {data.comments?.map((c) => (
                <View
                  key={c.kind + c.id}
                  style={[styles.card, { padding: 14, gap: 7 }]}
                >
                  <Txt>{c.body}</Txt>
                  <Action
                    compact
                    title={
                      ar
                        ? c.name_ar || catalogName(c.name_en, "ar")
                        : c.name_en || c.name_ar
                    }
                    onPress={() => openItem(c.kind, c.target_id)}
                  />
                </View>
              ))}
              {!data.comments?.length ? <Empty ar={ar} /> : null}
            </View>
          ) : null}
          {tab === "followers" || tab === "following" ? (
            <View style={{ gap: 8 }}>
              {(
                tab === "followers"
                  ? data.can_view_followers === false
                  : data.can_view_following === false
              ) ? (
                <Txt>
                  {L(
                    "هذه القائمة خاصة بصاحب الحساب.",
                    "This list is private to the account owner.",
                    "この一覧はアカウント所有者だけが閲覧できます。",
                  )}
                </Txt>
              ) : (
                <>
                  {(tab === "followers" ? data.followers : data.following)?.map(
                    (m) => (
                      <MemberLink key={m.id} member={m} open={openMember} />
                    ),
                  )}
                  {!(tab === "followers" ? data.followers : data.following)
                    ?.length ? (
                    <Empty ar={ar} />
                  ) : null}
                </>
              )}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
function ProfileAction({
  title,
  icon,
  onPress,
  selected,
  variant = "secondary",
  disabled = false,
  dashed = false,
}: {
  title: string;
  icon?: IconName;
  onPress: () => void;
  selected?: boolean;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  dashed?: boolean;
}) {
  return (
    <PillButton
      title={title}
      icon={icon}
      selected={selected}
      variant={variant}
      disabled={disabled}
      dashed={dashed}
      onPress={onPress}
      labelLines={2}
    />
  );
}
/** A member's post count beside their photo; hidden until it is known. */
function PostCount({ authorId, own, selected, onPress }: { authorId: string; own: boolean; selected: boolean; onPress: () => void }) {
  const L = useLabels();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    let query = supabase.from("posts").select("id", { count: "exact", head: true }).eq("user_id", authorId);
    if (!own) query = query.eq("visibility", "public").eq("is_hidden", false);
    void query.then(({ count: total, error }) => { if (alive && !error && typeof total === "number") setCount(total); });
    return () => { alive = false; };
  }, [authorId, own]);
  return count === null ? null : <ProfileCount stacked count={count} label={L("منشور", "posts")} selected={selected} onPress={onPress} />;
}
function ProfileCount({
  count,
  label,
  selected,
  onPress,
  disabled = false,
  stacked = false,
}: {
  count: number | null;
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  stacked?: boolean;
}) {
  const L = useLabels();
  const ar = useContext(Language) === "ar";
  const privateList = count === null;
  const title = privateList ? label + " · " + L("خاص", "Private", "非公開") : `${count} ${label}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: disabled || privateList, selected }}
      disabled={disabled || privateList}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        flexDirection: stacked ? "column" : ar ? "row-reverse" : "row",
        alignItems: "center",
        justifyContent: "center",
        gap: stacked ? 0 : 5,
        paddingHorizontal: 4,
        borderBottomWidth: 2,
        borderColor: selected ? colors.teal : "transparent",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {privateList ? <Icon name="lock" size={14} color={colors.muted} /> : <Txt style={{ fontSize: 17, lineHeight: 24, fontWeight: "700", writingDirection: "ltr" }}>{count}</Txt>}
      <Txt style={{ fontSize: 13, lineHeight: 20, color: colors.muted }}>{privateList ? label + " · " + L("خاص", "Private", "非公開") : label}</Txt>
    </Pressable>
  );
}
function CollectionCard({
  name,
  subtitle,
  note,
  url,
  status,
  permission,
  bean = false,
  large = false,
  onPress,
  manage,
  tile,
}: {
  name: string;
  subtitle?: string;
  note?: string;
  url?: string | null;
  status?: string | null;
  permission?: string | null;
  bean?: boolean;
  large?: boolean;
  onPress: () => void;
  manage?: () => void;
  /** Side of a square grid tile, like a photo grid; no card around it. */
  tile?: number;
}) {
  const ar = useContext(Language) === "ar";
  const L = useLabels();
  if (tile) return (
    <Pressable testID="collection-tile" accessibilityRole="button" accessibilityLabel={name} onPress={onPress} style={{ width: tile, gap: 4 }}>
      <CollectionPhoto name={name} url={url} status={status} permission={permission} bean={bean} tile={tile} />
      <Txt numberOfLines={2} style={{ fontSize: 12, lineHeight: 18, textAlign: "center" }}>{name}</Txt>
    </Pressable>
  );
  return (
    <View style={[styles.card, { padding: 14, marginBottom: 0, gap: 0 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={name}
        onPress={onPress}
        style={{
          minHeight: large ? 168 : 94,
          flexDirection: ar ? "row-reverse" : "row",
          alignItems: "center",
          gap: 14,
        }}
      >
        <CollectionPhoto
          name={name}
          url={url}
          status={status}
          permission={permission}
          bean={bean}
          large={large}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Txt
            heading
            numberOfLines={3}
            style={{
              fontSize: large ? 20 : 16,
              lineHeight: large ? 28 : 24,
              fontWeight: "700",
            }}
          >
            {name}
          </Txt>
          {subtitle ? <Txt style={styles.muted}>{subtitle}</Txt> : null}
          {note ? <Txt style={styles.muted}>{note}</Txt> : null}
        </View>
      </Pressable>
      {manage ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            bean
              ? L("إدارة أكياسي", "Manage my bags")
              : L("إدارة معداتي", "Manage my equipment")
          }
          onPress={manage}
          style={{
            alignSelf: ar ? "flex-start" : "flex-end",
            minHeight: 44,
            minWidth: 44,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1,
            borderColor: colors.line,
            borderRadius: 12,
          }}
        >
          <Icon name="edit" size={18} color={colors.ink} />
        </Pressable>
      ) : null}
    </View>
  );
}
function Empty({ ar }: { ar: boolean }) {
  const i18nUi = useLabels();
  return (
    <Txt style={styles.muted}>
      {ar
        ? "لا توجد عناصر متاحة للعرض في هذا القسم."
        : i18nUi("لا توجد عناصر متاحة للعرض في هذا القسم.", "No visible items in this section.")}
    </Txt>
  );
}
const editStyle = {
  section: { fontSize: 13, lineHeight: 20, fontWeight: "700" as const, color: colors.muted },
};
