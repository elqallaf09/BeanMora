import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from './native';
import { Txt, colors, styles } from './ui';

/** Decorative motion stops for members who asked their device to reduce it. */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled?.().then(value => { if (alive) setReduce(!!value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', value => setReduce(!!value));
    return () => { alive = false; sub?.remove?.(); };
  }, []);
  return reduce;
}

export type Frame = { at: number; opacity?: number; x?: number; y?: number; scale?: number; scaleY?: number; rotate?: number };
type Ease = 'linear' | 'out' | 'inOut';
const EASING = { linear: Easing.linear, out: Easing.out(Easing.quad), inOut: Easing.inOut(Easing.quad) };
const CSS_EASING = { linear: 'linear', out: 'ease-out', inOut: 'ease-in-out' };
const transformOf = (f: Frame) => `translate(${f.x ?? 0}px, ${f.y ?? 0}px) rotate(${f.rotate ?? 0}deg) scale(${f.scale ?? 1}, ${(f.scale ?? 1) * (f.scaleY ?? 1)})`;

// The browser only accepts keyframes from a registered style sheet, never inline.
const webLoops = new Map<string, object>();
function webLoop(frames: Frame[], ms: number, delay: number, ease: Ease, once = false) {
  const key = JSON.stringify([frames, ms, delay, ease, once]);
  let made = webLoops.get(key);
  if (!made) {
    const keyframes = Object.fromEntries(frames.map(f => [Math.round(f.at * 100) + '%', { opacity: f.opacity ?? 1, transform: transformOf(f) }]));
    made = StyleSheet.create({ loop: { animationKeyframes: keyframes, animationDuration: ms + 'ms', animationDelay: delay + 'ms',
      animationIterationCount: once ? 1 : 'infinite', animationFillMode: 'both', animationTimingFunction: CSS_EASING[ease] } as object }).loop;
    webLoops.set(key, made);
  }
  return made;
}

/** One endlessly repeating movement. The browser runs it as a CSS animation and
 * the phone on the native driver, so neither spends script time per frame. */
export function Loop({ frames, ms, delay = 0, ease = 'linear', style, children }: {
  frames: Frame[]; ms: number; delay?: number; ease?: Ease; style: object; children?: ReactNode;
}) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const run = Animated.sequence([
      Animated.delay(delay),
      Animated.loop(Animated.timing(t, { toValue: 1, duration: ms, easing: EASING[ease], useNativeDriver: true })),
    ]);
    run.start();
    return () => run.stop();
  }, [t, ms, delay, ease]);
  if (Platform.OS === 'web') return <View pointerEvents="none" style={[style, { opacity: frames[0].opacity ?? 1 }, webLoop(frames, ms, delay, ease)]}>{children}</View>;
  const at = frames.map(f => f.at), range = (pick: (f: Frame) => number) => t.interpolate({ inputRange: at, outputRange: frames.map(pick) });
  return <Animated.View pointerEvents="none" style={[style, { opacity: range(f => f.opacity ?? 1), transform: [
    { translateX: range(f => f.x ?? 0) }, { translateY: range(f => f.y ?? 0) },
    { rotate: t.interpolate({ inputRange: at, outputRange: frames.map(f => (f.rotate ?? 0) + 'deg') }) },
    { scaleX: range(f => f.scale ?? 1) }, { scaleY: range(f => (f.scale ?? 1) * (f.scaleY ?? 1)) },
  ] }]}>{children}</Animated.View>;
}

/** A falling stream of liquid: a steady column with light sliding down it. */
export function Stream({ active, x, top, height, width = 6, color = '#9FD8E6', still = false }: {
  active: boolean; x: number; top: number; height: number; width?: number; color?: string; still?: boolean;
}) {
  if (!active || height < 4) return null;
  // The column's length follows the surface; the light travels a fixed run so its loop never restarts.
  const run = 110, glint = { position: 'absolute', left: 1, top: -10, width: Math.max(1, width - 3), height: 10, borderRadius: 3, backgroundColor: '#FFFFFF' };
  const frames: Frame[] = [{ at: 0, opacity: 0, y: 0 }, { at: 0.15, opacity: 0.75, y: run * 0.15 }, { at: 1, opacity: 0.75, y: run }];
  return <View pointerEvents="none" style={{ position: 'absolute', left: x, top, width, height, borderRadius: width / 2, backgroundColor: color, opacity: 0.85, overflow: 'hidden' }}>
    {still ? null : <><Loop frames={frames} ms={560} style={glint} /><Loop frames={frames} ms={560} delay={280} style={glint} /></>}
  </View>;
}

const RING: Frame[] = [{ at: 0, opacity: 0, scale: 0.25 }, { at: 0.15, opacity: 0.8, scale: 0.45 }, { at: 1, opacity: 0, scale: 1.5 }];
/** Rings spreading where a stream meets the surface. */
export function Ripple({ active, x, y, color = '#FFFFFF' }: { active: boolean; x: number; y: number; color?: string }) {
  if (!active) return null;
  const ring = { position: 'absolute', left: x - 14, top: y - 4, width: 28, height: 8, borderRadius: 14, borderWidth: 1.5, borderColor: color };
  return <><Loop frames={RING} ms={900} ease="out" style={ring} /><Loop frames={RING} ms={900} delay={450} ease="out" style={ring} /></>;
}

/** Slow wisps of steam drifting up from hot coffee. */
export function Steam({ active, x, y, color = '#FFFFFF', spread = 22 }: { active: boolean; x: number; y: number; color?: string; spread?: number }) {
  if (!active) return null;
  return <>{[0, 1, 2].map(i => <Loop key={i} ms={2600} delay={i * 870}
    frames={[{ at: 0, opacity: 0, y: 0, scaleY: 0.7 }, { at: 0.25, opacity: 0.38, y: -8, x: i % 2 ? -3 : 3, scaleY: 0.9 }, { at: 1, opacity: 0, y: -30, x: 0, scaleY: 1.5 }]}
    style={{ position: 'absolute', left: x + (i - 1) * spread / 2 - 2, top: y - 16, width: 4, height: 16, borderRadius: 3, backgroundColor: color }} />)}</>;
}

const BUBBLE: Frame[] = [{ at: 0, opacity: 0, y: 8, scale: 0.5 }, { at: 0.2, opacity: 1, y: 4, scale: 0.65 }, { at: 0.85, opacity: 1, y: -7, scale: 1.1 }, { at: 1, opacity: 0, y: -10, scale: 1.2 }];
/** Gas escaping fresh grounds while they bloom. */
export function Bubbles({ active, x, y, width }: { active: boolean; x: number; y: number; width: number }) {
  if (!active) return null;
  return <>{[0.1, 0.36, 0.62, 0.86].map((spot, i) => <Loop key={i} frames={BUBBLE} ms={1100} delay={i * 280}
    style={{ position: 'absolute', left: x + spot * width, top: y, width: 6, height: 6, borderRadius: 3, borderWidth: 1, borderColor: '#F0D2A8', backgroundColor: '#C8894C66' }} />)}</>;
}

/** The current instruction. It lands with a small beat whenever it changes. */
export function PhaseTitle({ text, still = false }: { text: string; still?: boolean }) {
  const beat = useRef(new Animated.Value(1)).current, first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (still) return;
    beat.setValue(0);
    Animated.timing(beat, { toValue: 1, duration: 320, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }).start();
  }, [text, still, beat]);
  return <Animated.View style={{ opacity: beat.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
    transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }}>
    <Txt style={{ color: '#FFFFFFFF', fontWeight: '700', textAlign: 'center' }}>{text}</Txt>
  </Animated.View>;
}

/** Recipe cards still on their way: their outline, with light passing over it. */
export function SearchSkeleton({ label, rows = 3, rtl = false }: { label: string; rows?: number; rtl?: boolean }) {
  const reduce = useReduceMotion();
  const [width, setWidth] = useState(320);
  const bar = (w: string | number, h = 12) => <View style={{ width: w as number, height: h, borderRadius: 6, backgroundColor: '#E9DFD3' }} />;
  return <View testID="search-skeleton" accessibilityRole="progressbar" accessibilityLabel={label} onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ gap: 12 }}>
    {Array.from({ length: rows }, (_, i) => <View key={i} style={[styles.card, { padding: 16, gap: 10, overflow: 'hidden', opacity: 1 - i * 0.22, direction: 'ltr', alignItems: rtl ? 'flex-end' : 'flex-start' }]}>
      {bar('62%', 16)}{bar('38%')}
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 8 }}>{bar(64, 22)}{bar(64, 22)}{bar(48, 22)}</View>
      {reduce ? null : <Loop key={width} ms={1400} delay={i * 120} ease="inOut" frames={[{ at: 0, x: -130 }, { at: 0.7, x: width + 20 }, { at: 1, x: width + 20 }]}
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 110, flexDirection: 'row', direction: 'ltr' }}>
        {[0.2, 0.4, 0.62, 0.4, 0.2].map((o, n) => <View key={n} style={{ flex: 1, backgroundColor: colors.paper, opacity: o }} />)}
      </Loop>}
    </View>)}
  </View>;
}

const BEACON: Frame[] = [{ at: 0, opacity: 0.9, scale: 0.5 }, { at: 0.7, opacity: 0, scale: 1.7 }, { at: 1, opacity: 0, scale: 1.7 }];
/** One pulse a second on the spot the next pour will land, in its last seconds of waiting. */
export function Beacon({ active, x, y }: { active: boolean; x: number; y: number }) {
  if (!active) return null;
  return <Loop frames={BEACON} ms={1000} ease="out" style={{ position: 'absolute', left: x - 13, top: y - 13, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#9FD8E6' }} />;
}

const GLOW: Frame[] = [{ at: 0, opacity: 0, scale: 0.82 }, { at: 0.4, opacity: 1, scale: 1 }, { at: 1, opacity: 0, scale: 1.2 }];
/** A warm halo breathing behind the brewer once the coffee is ready. Rings of
 * falling strength stand in for a soft edge. */
export function Glow({ active, x, y, size = 190 }: { active: boolean; x: number; y: number; size?: number }) {
  if (!active) return null;
  return <Loop frames={GLOW} ms={2600} ease="inOut" style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    {[1, 0.8, 0.6, 0.4].map(share => <View key={share} style={{ position: 'absolute', width: size * share, height: size * share, borderRadius: size * share / 2, backgroundColor: '#E5C29E', opacity: 0.055 }} />)}
  </Loop>;
}

const RISE: Frame[] = [{ at: 0, opacity: 0, y: 10 }, { at: 1, opacity: 1, y: 0 }];
/** A search result arriving: the first few rise into place one after another, once. */
export function Rise({ index, children }: { index: number; children: ReactNode }) {
  const reduce = useReduceMotion();
  const animate = !reduce && index < 6;
  const t = useRef(new Animated.Value(animate && Platform.OS !== 'web' ? 0 : 1)).current;
  useEffect(() => {
    if (!animate || Platform.OS === 'web') { t.setValue(1); return; }
    const run = Animated.timing(t, { toValue: 1, duration: 240, delay: index * 45, easing: EASING.out, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [t, animate, index]);
  if (Platform.OS === 'web') return <View style={animate ? webLoop(RISE, 240, index * 45, 'out', true) : null}>{children}</View>;
  return <Animated.View style={{ opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}
