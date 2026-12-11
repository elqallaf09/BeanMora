import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useVideoPlayer, VideoView } from 'expo-video';
import { FlatList, Image, Platform, Pressable, RefreshControl, ScrollView, TextInput, View, useWindowDimensions } from './native';
import { supabase } from './client';
import { RECIPE_FIELDS, mapRecipe, type RecipeItem, type RecipeRow } from './data';
import { methodLabel } from './localizedContent';
import { RecipeVisual } from './RecipeVisual';
import { useContentMedia } from './useContentMedia';
import { ReelsViewer, type Reel } from './ReelsViewer';
import { Action, Icon, Language, Txt, colors, styles, useLabels } from './ui';
import { PostComposer } from './PostComposer';

type Media = { url: string; media_type: 'image' | 'video' };
type PostTile = { kind: 'post'; id: string; user_id: string; brew_method: string | null; body: string | null; created_at: string; media: Media; likes: number };
type RecipeTile = { kind: 'recipe'; id: string; recipe: RecipeItem };
type Tile = PostTile | RecipeTile;
type Filter = 'all' | 'video' | string;

type Db = NonNullable<typeof supabase>;
type Source<T> = { status: 'loading' | 'ready' | 'error'; data: T | null };

function useDiscoverSource<T>(read: (db: Db, signal: AbortSignal) => Promise<T>) {
  const [source, setSource] = useState<Source<T>>({ status: 'loading', data: null });
  const request = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSource(previous => previous.status === 'loading' ? previous : { ...previous, status: 'loading' });
    try {
      if (!supabase) throw new Error('Discover is unavailable');
      const data = await read(supabase, controller.signal);
      if (!controller.signal.aborted) setSource({ status: 'ready', data });
    } catch {
      if (!controller.signal.aborted) setSource(previous => ({ ...previous, status: 'error' }));
    }
  }, [read]);
  useEffect(() => {
    void reload();
    return () => request.current?.abort();
  }, [reload]);
  return { ...source, reload };
}

const POSTS = 120;
const EMPTY_POSTS: PostTile[] = [];
const EMPTY_RECIPES: RecipeTile[] = [];
const EMPTY_NAMES: Record<string, string> = {};
// Popular posts rise, but a like loses half its weight every three days.
export function discoverScore(likes: number, createdAt: string, now = Date.now()) {
  const days = Math.max(0, (now - Date.parse(createdAt)) / 86_400_000);
  return (1 + likes) * Math.pow(0.5, days / 3);
}

/** Instagram-style grid of the community's public coffee photos and videos. */
export function DiscoverGrid({ userId, openPost, openRecipe, login }: { userId: string | null; openPost: (id: string) => void; openRecipe: (recipe: RecipeItem) => void; login: () => void }) {
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const i18nUi = useLabels();
  const { width } = useWindowDimensions();
  const [headerHeight, setHeaderHeight] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [composing, setComposing] = useState(false);
  const [me, setMe] = useState<{ name: string; avatar: string | null }>({ name: '', avatar: null });
  const share = () => { if (!userId) { login(); return; } setComposing(true); };
  const [reels, setReels] = useState<{ list: Reel[]; start: number } | null>(null);
  // A video opens full screen with every other video after it, to swipe through.
  async function openReels(id: string) {
    const videos = tiles.filter((t): t is PostTile => t.kind === 'post' && t.media.media_type === 'video');
    const start = Math.max(0, videos.findIndex(v => v.id === id));
    const base = videos.map((v): Reel => ({ id: v.id, user_id: v.user_id, body: v.body, url: v.media.url, likes: v.likes, comments: 0, liked: false, name: names[v.user_id] ?? '' }));
    setReels({ list: base, start });
    if (!supabase || !videos.length) return;
    const ids = videos.map(v => v.id);
    const [comments, mine] = await Promise.all([
      supabase.from('comments').select('post_id').in('post_id', ids).eq('is_hidden', false),
      userId ? supabase.from('post_likes').select('post_id').in('post_id', ids).eq('user_id', userId) : Promise.resolve({ data: [] as { post_id: string }[] }),
    ]);
    const count = new Map<string, number>();
    for (const row of (comments.data ?? []) as { post_id: string }[]) count.set(row.post_id, (count.get(row.post_id) ?? 0) + 1);
    const liked = new Set(((mine.data ?? []) as { post_id: string }[]).map(row => row.post_id));
    setReels(r => r && { ...r, list: r.list.map(reel => ({ ...reel, comments: count.get(reel.id) ?? 0, liked: liked.has(reel.id) })) });
  }
  useEffect(() => {
    if (!userId || !supabase) return; let alive = true;
    void supabase.from('profiles').select('name,avatar_url').eq('id', userId).maybeSingle().then(({ data }) => { if (alive && data) setMe({ name: (data as { name?: string }).name ?? '', avatar: (data as { avatar_url?: string | null }).avatar_url ?? null }); });
    return () => { alive = false; };
  }, [userId]);

  const readPosts = useCallback(async (db: Db, signal: AbortSignal) => {
    const [postResult, blockResult] = await Promise.all([
      db.from('posts').select('id,user_id,brew_method,body,created_at,media:post_media(url,media_type)')
        .eq('visibility', 'public').eq('is_hidden', false).order('created_at', { ascending: false }).limit(POSTS).abortSignal(signal),
      userId ? db.from('blocks').select('blocked_id').eq('blocker_id', userId).abortSignal(signal) : Promise.resolve({ data: [], error: null }),
    ]);
    if (postResult.error || blockResult.error) throw postResult.error ?? blockResult.error;
    const blocked = new Set((blockResult.data ?? []).map(row => (row as { blocked_id: string }).blocked_id));
    const rows = ((postResult.data ?? []) as unknown as (Omit<PostTile, 'kind' | 'media' | 'likes'> & { media: Media[] | null })[])
      .filter(row => !blocked.has(row.user_id) && row.media?.length);
    const ids = rows.map(row => row.id);
    const [likeResult, profileResult] = await Promise.all([
      ids.length ? db.from('post_likes').select('post_id').in('post_id', ids).abortSignal(signal) : Promise.resolve({ data: [], error: null }),
      rows.length ? db.from('profiles').select('id,name,username').in('id', [...new Set(rows.map(row => row.user_id))]).abortSignal(signal) : Promise.resolve({ data: [], error: null }),
    ]);
    const likes = new Map<string, number>();
    for (const row of (likeResult.data ?? []) as { post_id: string }[]) likes.set(row.post_id, (likes.get(row.post_id) ?? 0) + 1);
    const now = Date.now();
    const tiles: PostTile[] = rows.map((row): PostTile => ({ kind: 'post', id: row.id, user_id: row.user_id, brew_method: row.brew_method, body: row.body, created_at: row.created_at, media: row.media![0], likes: likes.get(row.id) ?? 0 }))
      .sort((a, b) => discoverScore(b.likes, b.created_at, now) - discoverScore(a.likes, a.created_at, now));
    const names = Object.fromEntries(((profileResult.data ?? []) as { id: string; name: string | null; username: string | null }[]).map(p => [p.id, [p.name, p.username].filter(Boolean).join(' ')]));
    return { tiles, names };
  }, [userId]);
  const readRecipes = useCallback(async (db: Db, signal: AbortSignal) => {
    const result = await db.from('recipes').select(RECIPE_FIELDS).eq('visibility', 'public')
      .order('created_at', { ascending: false }).limit(60).abortSignal(signal);
    if (result.error) throw result.error;
    return ((result.data ?? []) as unknown as RecipeRow[]).flatMap((row): RecipeTile[] => {
      const recipe = mapRecipe(row, locale);
      return recipe && (recipe.coverUrl || recipe.coffeeImages?.length) ? [{ kind: 'recipe', id: recipe.id, recipe }] : [];
    });
  }, [locale]);
  const postSource = useDiscoverSource(readPosts);
  const recipeSource = useDiscoverSource(readRecipes);
  const posts = postSource.data?.tiles ?? EMPTY_POSTS;
  const names = postSource.data?.names ?? EMPTY_NAMES;
  const recipes = recipeSource.data ?? EMPTY_RECIPES;
  const loading = postSource.status === 'loading' || recipeSource.status === 'loading';
  const postsFailed = postSource.status === 'error';
  const recipesFailed = recipeSource.status === 'error';
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([postSource.reload(), recipeSource.reload()]);
    } finally {
      setRefreshing(false);
    }
  }
  function retryFailed() {
    if (postsFailed) void postSource.reload();
    if (recipesFailed) void recipeSource.reload();
  }

  const methodsInUse = useMemo(() => [...new Set([...posts.map(p => p.brew_method), ...recipes.map(r => r.recipe.method)].filter((m): m is string => !!m))], [posts, recipes]);
  const tiles = useMemo(() => {
    const text = query.trim().toLowerCase();
    const method = (tile: Tile) => tile.kind === 'post' ? tile.brew_method : tile.recipe.method;
    const matches = (tile: Tile) => {
      if (filter === 'video' && (tile.kind !== 'post' || tile.media.media_type !== 'video')) return false;
      if (filter !== 'all' && filter !== 'video' && method(tile) !== filter) return false;
      if (!text) return true;
      const hay = tile.kind === 'post'
        ? [tile.body, names[tile.user_id], methodLabel(tile.brew_method, locale)]
        : [tile.recipe.title, tile.recipe.author, methodLabel(tile.recipe.method, locale)];
      return hay.some(value => value?.toLowerCase().includes(text));
    };
    const own = posts.filter(matches);
    // Recipe covers fill the grid until members have posted enough of their own.
    const fill = own.length >= 24 || filter === 'video' ? [] : recipes.filter(matches).slice(0, 24 - own.length);
    return [...own, ...fill] as Tile[];
  }, [posts, recipes, names, query, filter, locale]);

  const size = (Math.min(width, 1120) - 4) / 3;
  const row = ar ? 'row-reverse' as const : 'row' as const;
  const chip = (value: Filter, label: string) => {
    const on = filter === value;
    return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => setFilter(on && value !== 'all' ? 'all' : value)}
      style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: on ? colors.teal : colors.line, backgroundColor: on ? colors.chip : colors.paper }}>
      <Txt style={{ fontSize: 14, fontWeight: on ? '700' : '500', color: on ? colors.teal : colors.ink }}>{label}</Txt>
    </Pressable>;
  };

  const empty = !tiles.length && postSource.status === 'ready' && recipeSource.status === 'ready';
  const header = <View onLayout={event => setHeaderHeight(event.nativeEvent.layout.height)}>
    <View style={{ paddingHorizontal: 14, paddingTop: 8, gap: 10 }}>
      <View style={{ flexDirection: row, alignItems: 'center', gap: 8, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44 }}>
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput value={query} onChangeText={setQuery} accessibilityLabel={ar ? 'ابحث في اكتشف' : i18nUi('ابحث في اكتشف', 'Search Explore')} placeholder={ar ? 'ابحث' : i18nUi('ابحث', 'Search')} placeholderTextColor={colors.muted} returnKeyType="search"
          style={{ flex: 1, fontSize: 16, color: colors.ink, textAlign: ar ? 'right' : 'left', paddingVertical: 10 }} />
        {Platform.OS === 'web' ? <Action compact title={i18nUi('تحديث', 'Refresh')} disabled={refreshing} onPress={refresh} /> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, flexDirection: row, paddingBottom: 4 }}>
        {posts.some(p => p.media.media_type === 'video') ? chip('video', ar ? 'فيديو' : i18nUi('فيديو', 'Video')) : null}
        {methodsInUse.map(m => chip(m, methodLabel(m, locale)))}
      </ScrollView>
    </View>
    {postsFailed || recipesFailed ? <View style={{ alignItems: 'center', gap: 6, padding: 12 }}>
      <Txt accessibilityRole="alert" style={styles.error}>{postsFailed && recipesFailed
        ? i18nUi('تعذّر تحميل اكتشف. أعد المحاولة.', 'Could not load Explore. Try again.')
        : postsFailed
          ? i18nUi('تعذّر تحميل المنشورات.', 'Could not load posts. Try again.')
          : i18nUi('تعذّر تحميل الوصفات.', 'Could not load recipes.')}</Txt>
      <Action compact title={i18nUi('إعادة المحاولة', 'Try again')} onPress={retryFailed} />
    </View> : null}
    {loading && tiles.length > 0 ? <Txt style={[styles.muted, { textAlign: 'center' }]}>{i18nUi('جارٍ التحميل…', 'Loading…')}</Txt> : null}
  </View>;
  const rowHeight = size + 2;
  const gridWidth = size * 3 + 4;
  return <View style={{ flex: 1 }}>
    <FlatList testID="discover-grid" data={tiles} numColumns={3} keyExtractor={tile => tile.kind + tile.id}
      getItemLayout={(_, index) => ({ index, length: rowHeight, offset: headerHeight + index * rowHeight })}
      initialNumToRender={6} maxToRenderPerBatch={4} windowSize={5}
      keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 120 }}
      columnWrapperStyle={{ width: gridWidth, alignSelf: 'center', flexDirection: row, gap: 2, marginBottom: 2 }}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing && loading} onRefresh={refresh} />}
      ListEmptyComponent={empty ? <View style={{ alignItems: 'center' }}>
        <Txt style={[styles.muted, { padding: 24, textAlign: 'center' }]}>
          {i18nUi('لا توجد صور أو فيديوهات هنا بعد. كن أول من يشارك.', 'No photos or videos here yet. Be the first to share.')}
        </Txt>
        <Action compact variant="primary" title={i18nUi('أضف صورة أو فيديو', 'Add a photo or video')} onPress={share} />
      </View> : loading ? <View accessible accessibilityRole="progressbar" accessibilityLabel={i18nUi('جارٍ التحميل…', 'Loading…')} style={{ width: gridWidth, alignSelf: 'center', flexDirection: row, flexWrap: 'wrap', gap: 2 }}>
        {Array.from({ length: 9 }, (_, i) => <View key={i} testID="discover-skeleton" style={{ width: size, height: size, backgroundColor: colors.chip, opacity: 0.55 + (i % 3) * 0.12 }} />)}
      </View> : null}
      renderItem={({ item: tile }) => tile.kind === 'post'
        ? <PostCell tile={tile} size={size} label={tile.body || names[tile.user_id] || (ar ? 'منشور قهوة' : i18nUi('منشور قهوة', 'Coffee post'))} onPress={() => tile.media.media_type === 'video' ? void openReels(tile.id) : openPost(tile.id)} />
        : <Pressable testID="discover-recipe" accessibilityRole="button" accessibilityLabel={tile.recipe.title} onPress={() => openRecipe(tile.recipe)} style={{ width: size, height: size, overflow: 'hidden', backgroundColor: colors.cream }}>
          <RecipeVisual recipe={tile.recipe} />
        </Pressable>}
    />
    <Pressable testID="discover-add" accessibilityRole="button" accessibilityLabel={ar ? 'إضافة صورة أو فيديو' : i18nUi('إضافة صورة أو فيديو', 'Add a photo or video')} onPress={share}
      style={({ pressed }) => ({ position: 'absolute', bottom: 18, [ar ? 'left' : 'right']: 18, width: 56, height: 56, borderRadius: 28, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 })}>
      <Icon name="plus" size={26} color="#FFFFFF" />
    </Pressable>
    {reels ? <ReelsViewer reels={reels.list} start={reels.start} userId={userId} close={() => setReels(null)} openComments={openPost} login={login} /> : null}
    {composing && userId ? <PostComposer owner={userId} name={me.name} avatar={me.avatar} close={() => setComposing(false)} saved={() => { setComposing(false); void postSource.reload(); }} /> : null}
  </View>;
}

function PostCell({ tile, size, label, onPress }: { tile: PostTile; size: number; label: string; onPress: () => void }) {
  const url = useContentMedia(tile.media.url);
  const video = tile.media.media_type === 'video';
  return <Pressable testID="discover-post" accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: size, height: size, overflow: 'hidden', backgroundColor: colors.cream }}>
    {url ? video ? <VideoFrame url={url} /> : <Image source={{ uri: url }} resizeMethod="resize" resizeMode="cover" style={{ width: '100%', height: '100%' }} /> : null}
    {video ? <View pointerEvents="none" style={{ position: 'absolute', top: 6, right: 6 }}><Icon name="play" size={18} color="#FFFFFF" /></View> : null}
  </Pressable>;
}

// Videos play on their own in the grid, muted and looping, like Instagram's
// Explore; tapping opens the post with sound and controls.
function VideoFrame({ url }: { url: string }) {
  const player = useVideoPlayer(url, p => { p.muted = true; p.loop = true; p.play(); });
  return <View pointerEvents="none" style={{ width: '100%', height: '100%' }}>
    <VideoView player={player} nativeControls={false} allowsVideoFrameAnalysis={false} contentFit="cover" style={{ width: '100%', height: '100%' }} />
  </View>;
}
