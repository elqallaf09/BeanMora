import { useContext, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, Share, StyleSheet, useWindowDimensions, View, type ViewToken } from './native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { supabase } from './client';
import { useContentMedia } from './useContentMedia';
import { shareUrl } from './shareLinks';
import { recordActivity } from './contentActivity';
import { Icon, IconButton, Language, Txt, useLabels } from './ui';
import { ReelComments } from './ReelComments';

export type Reel = { id: string; user_id: string; body: string | null; url: string; likes: number; comments: number; liked: boolean; name: string };
const white = '#FFFFFFFF', dim = '#FFFFFFCC';

/** Videos full screen, one per swipe, like Instagram Reels and TikTok:
 * swipe up for the next one, tap to pause, like, comment and share on the side. */
export function ReelsViewer({ reels, start, userId, close, login }: {
  reels: Reel[]; start: number; userId: string | null; close: () => void; login: () => void;
}) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const T = (a: string, e: string) => (ar ? a : i18nUi(a, e));
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [active, setActive] = useState(start);
  const [items, setItems] = useState(reels);
  useEffect(() => { recordActivity('post', items[active]?.id, 'view'); }, [active, items]);
  const [commenting, setCommenting] = useState<number | null>(null);
  // Comment counts and the member's own likes arrive a moment after opening.
  useEffect(() => { setItems(reels); }, [reels]);
  const viewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find(v => v.isViewable);
    if (first?.index != null) { setActive(first.index); setCommenting(null); }
  }).current;

  async function like(index: number) {
    if (!userId) { close(); login(); return; }
    const item = items[index]; if (!item || !supabase) return;
    const was = item.liked;
    const flip = (on: boolean) => setItems(list => list.map((r, i) => i === index ? { ...r, liked: on, likes: Math.max(0, r.likes + (on ? 1 : -1)) } : r));
    flip(!was);
    const { error } = was
      ? await supabase.from('post_likes').delete().eq('post_id', item.id).eq('user_id', userId)
      : await supabase.from('post_likes').insert({ post_id: item.id, user_id: userId });
    if (error) flip(was);
  }
  async function share(item: Reel) {
    const url = shareUrl('post', item.id); if (!url) return;
    try { await Share.share({ message: url, url }); recordActivity('post', item.id, 'share'); } catch { /* closed */ }
  }

  return <Modal visible animationType="slide" onRequestClose={close} supportedOrientations={['portrait']}>
    <View testID="reels-viewer" style={{ flex: 1, backgroundColor: '#000000FF' }}>
      <FlatList
        data={items}
        keyExtractor={item => item.id}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        initialScrollIndex={start}
        getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
        onViewableItemsChanged={viewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        windowSize={3}
        renderItem={({ item, index }) => <View testID="reel" style={{ width, height }}>
          <ReelVideo source={item.url} active={index === active} label={item.body || item.name} />
          <View style={{ position: 'absolute', [ar ? 'left' : 'right']: 10, bottom: insets.bottom + 90, alignItems: 'center', gap: 18 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={item.liked ? T('إلغاء الإعجاب', 'Unlike') : T('إعجاب', 'Like')} accessibilityState={{ selected: item.liked }} onPress={() => void like(index)} style={{ alignItems: 'center' }}>
              <Icon name="heart" size={32} filled={item.liked} color={item.liked ? '#E0245EFF' : white} />
              <Txt style={{ color: white, fontSize: 13, fontWeight: '700' }}>{item.likes}</Txt>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={T('التعليقات', 'Comments')} onPress={() => setCommenting(index)} style={{ alignItems: 'center' }}>
              <Icon name="comment" size={30} color={white} />
              <Txt style={{ color: white, fontSize: 13, fontWeight: '700' }}>{item.comments}</Txt>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={T('مشاركة', 'Share')} onPress={() => void share(item)} style={{ alignItems: 'center' }}>
              <Icon name="share" size={30} color={white} />
            </Pressable>
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', left: ar ? 70 : 14, right: ar ? 14 : 70, bottom: insets.bottom + 24, gap: 4 }}>
            <Txt style={{ color: white, fontWeight: '700', fontSize: 15 }}>{item.name}</Txt>
            {item.body ? <Txt numberOfLines={3} style={{ color: dim, fontSize: 14 }}>{item.body}</Txt> : null}
          </View>
        </View>}
      />
      {commenting !== null && items[commenting] ? <ReelComments postId={items[commenting].id} author={items[commenting].user_id} userId={userId} login={login}
        close={() => setCommenting(null)} counted={n => setItems(list => list.map((r, i) => i === commenting ? { ...r, comments: n } : r))} /> : null}
      <View style={{ position: 'absolute', top: insets.top + 6, [ar ? 'right' : 'left']: 8 }}>
        <IconButton name="close" color={white} label={T('إغلاق', 'Close')} onPress={close} />
      </View>
    </View>
  </Modal>;
}

function ReelVideo({ source, active, label }: { source: string; active: boolean; label: string }) {
  const url = useContentMedia(source);
  return url ? <ReelPlayer key={url} url={url} active={active} label={label} /> : <View style={StyleSheet.absoluteFill} />;
}
function ReelPlayer({ url, active, label }: { url: string; active: boolean; label: string }) {
  const [paused, setPaused] = useState(false);
  const player = useVideoPlayer(url, p => { p.loop = true; });
  useEffect(() => {
    try { if (active && !paused) player.play(); else player.pause(); } catch { /* released */ }
  }, [active, paused, player]);
  useEffect(() => { if (!active) setPaused(false); }, [active]);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setPaused(p => !p)} style={StyleSheet.absoluteFill}>
    <VideoView player={player} nativeControls={false} allowsVideoFrameAnalysis={false} contentFit="cover" style={StyleSheet.absoluteFill} />
    {paused ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><Icon name="play" size={64} color={dim} /></View> : null}
  </Pressable>;
}
