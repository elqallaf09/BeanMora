import { useContext, useEffect, useState } from 'react';
import { Image, Pressable, View, useWindowDimensions } from './native';
import { ReelsViewer, type Reel } from './ReelsViewer';
import { supabase } from './client';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useContentMedia } from './useContentMedia';
import { Icon, Language, Txt, colors, styles, useLabels } from './ui';

type Media = { url: string; media_type: 'image' | 'video' };
export type GridPost = { id: string; body: string | null; created_at: string; media: Media[] | null };

/** A profile's posts as Instagram's three-column grid, newest first. */
export function ProfilePostGrid({ authorId, userId, open, name = '', login }: { authorId: string; userId: string | null; open: (id: string) => void; name?: string; login?: () => void }) {
  const L = useLabels();
  const ar = useContext(Language) === 'ar';
  const { width } = useWindowDimensions();
  const [posts, setPosts] = useState<GridPost[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!supabase) { setFailed(true); return; }
    const controller = new AbortController();
    setFailed(false);
    let query = supabase.from('posts').select('id,body,created_at,media:post_media(url,media_type)').eq('user_id', authorId);
    // Others see only public posts; the owner also sees their own private ones.
    if (authorId !== userId) query = query.eq('visibility', 'public').eq('is_hidden', false);
    void query.order('created_at', { ascending: false }).limit(300).abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error) setFailed(true); else setPosts((data ?? []) as unknown as GridPost[]);
    });
    return () => controller.abort();
  }, [authorId, userId]);
  const [reels, setReels] = useState<{ list: Reel[]; start: number } | null>(null);
  // A video opens full screen, like Reels, with the member's other videos after it.
  async function openReels(id: string) {
    const videos = (posts ?? []).filter(p => p.media?.[0]?.media_type === 'video');
    const base = videos.map((v): Reel => ({ id: v.id, user_id: authorId, body: v.body, url: v.media![0].url, likes: 0, comments: 0, liked: false, name }));
    setReels({ list: base, start: Math.max(0, videos.findIndex(v => v.id === id)) });
    if (!supabase || !videos.length) return;
    const ids = videos.map(v => v.id);
    const [likes, comments] = await Promise.all([
      supabase.from('post_likes').select('post_id,user_id').in('post_id', ids),
      supabase.from('comments').select('post_id').in('post_id', ids).eq('is_hidden', false),
    ]);
    const count = (rows: { post_id: string }[] | null, post: string) => (rows ?? []).filter(r => r.post_id === post).length;
    const mine = new Set(((likes.data ?? []) as { post_id: string; user_id: string }[]).filter(r => r.user_id === userId).map(r => r.post_id));
    setReels(r => r && { ...r, list: r.list.map(reel => ({ ...reel, likes: count(likes.data as { post_id: string }[] | null, reel.id), comments: count(comments.data as { post_id: string }[] | null, reel.id), liked: mine.has(reel.id) })) });
  }
  const size = (Math.min(width, 1120) - 32 - 4) / 3;
  if (failed) return <Txt accessibilityRole="alert" style={styles.error}>{L('تعذّر تحميل المنشورات.', 'Could not load posts.')}</Txt>;
  if (!posts) return <View accessible accessibilityRole="progressbar" accessibilityLabel={L('جارٍ التحميل…', 'Loading…')} style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 2 }}>
    {Array.from({ length: 6 }, (_, i) => <View key={i} style={{ width: size, height: size, backgroundColor: colors.chip, opacity: 0.6 }} />)}
  </View>;
  if (!posts.length) return <Txt style={[styles.muted, { textAlign: 'center', padding: 24 }]}>{L('لا توجد منشورات بعد.', 'No posts yet.')}</Txt>;
  return <View testID="profile-post-grid" style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 2 }}>
    {posts.map(post => <Cell key={post.id} post={post} size={size} open={() => login && post.media?.[0]?.media_type === 'video' ? void openReels(post.id) : open(post.id)} fallback={L('منشور قهوة', 'Coffee post')} />)}
    {reels && login ? <ReelsViewer reels={reels.list} start={reels.start} userId={userId} close={() => setReels(null)} login={() => { setReels(null); login(); }} /> : null}
  </View>;
}

function Cell({ post, size, open, fallback }: { post: GridPost; size: number; open: () => void; fallback: string }) {
  const first = post.media?.[0];
  const url = useContentMedia(first?.url ?? null);
  const video = first?.media_type === 'video';
  return <Pressable testID="profile-grid-post" accessibilityRole="button" accessibilityLabel={post.body || fallback} onPress={open}
    style={{ width: size, height: size, overflow: 'hidden', backgroundColor: first ? '#1F1712' : colors.cream, alignItems: 'center', justifyContent: 'center' }}>
    {url && video ? <VideoTile url={url} /> : url ? <Image source={{ uri: url }} resizeMethod="resize" resizeMode="cover" style={{ width: '100%', height: '100%' }} />
      : !first ? <Txt numberOfLines={5} style={{ padding: 8, fontSize: 13, textAlign: 'center', color: colors.ink }}>{post.body}</Txt> : null}
    {video ? <View pointerEvents="none" style={{ position: 'absolute', top: 6, right: 6 }}><Icon name="play" size={18} color="#FFFFFF" /></View> : null}
    {(post.media?.length ?? 0) > 1 ? <View pointerEvents="none" style={{ position: 'absolute', top: 6, left: 6, width: 14, height: 14, borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 3 }} /> : null}
  </Pressable>;
}

/** Instagram's grid / list switch above a profile's posts. */
export function PostLayoutSwitch({ grid, setGrid }: { grid: boolean; setGrid: (grid: boolean) => void }) {
  const L = useLabels();
  const tab = (on: boolean, label: string, onPress: () => void, glyph: React.ReactNode) =>
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={onPress}
      style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: on ? 2 : 1, borderColor: on ? colors.ink : colors.line }}>
      <View style={{ opacity: on ? 1 : 0.45 }}>{glyph}</View>
    </Pressable>;
  const square = (k: number) => <View key={k} style={{ width: 6, height: 6, backgroundColor: colors.ink, borderRadius: 1 }} />;
  const bar = (k: number) => <View key={k} style={{ width: 20, height: 4, backgroundColor: colors.ink, borderRadius: 1 }} />;
  return <View testID="profile-post-layout" accessibilityRole="tablist" style={{ flexDirection: 'row' }}>
    {tab(grid, L('عرض الشبكة', 'Grid view'), () => setGrid(true),
      <View style={{ width: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>{[0, 1, 2, 3, 4, 5, 6, 7, 8].map(square)}</View>)}
    {tab(!grid, L('عرض القائمة', 'List view'), () => setGrid(false),
      <View style={{ gap: 3 }}>{[0, 1, 2].map(bar)}</View>)}
  </View>;
}

// A video tile shows the video itself, muted and looping, as in Explore.
function VideoTile({ url }: { url: string }) {
  const player = useVideoPlayer(url, p => { p.muted = true; p.loop = true; p.play(); });
  return <View pointerEvents="none" style={{ width: '100%', height: '100%' }}>
    <VideoView player={player} nativeControls={false} allowsVideoFrameAnalysis={false} contentFit="cover" style={{ width: '100%', height: '100%' }} />
  </View>;
}
