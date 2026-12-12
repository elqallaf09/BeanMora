import { useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from './native';
import { Language, Txt, colors } from './ui';
import { Steam } from './BrewMotion';
import { EspressoPull, FlavorFall } from './FlavorLoader';
import { flavorMotifs, namesEspresso } from './flavorMotif';

const COFFEE = '#6B4226';
const CUP = 72, CUP_HEIGHT = 58;

/** A small brewing scene for waits: drops fall from a dripper into a cup that
 * fills, while the steps of the current task rotate underneath. */
/** With `flavor`, the wait is drawn as the tasting note being searched for. */
export function BrewLoader({ steps: plain, testID = 'brew-loader', flavor, method }: { steps: string[]; testID?: string; flavor?: string | null; method?: string | null }) {
  const motifs = flavorMotifs(flavor);
  // The default scene is a pour-over dripper; an espresso search pulls a shot instead.
  const espresso = !motifs.length && (method === 'espresso' || namesEspresso(flavor));
  const ar = useContext(Language) === 'ar';
  const steps = motifs.length ? [ar ? 'نبحث عن إيحاء ' + motifs.map(m => m.noteAr).join(' و') + '…' : 'Looking for ' + motifs.map(m => m.note).join(', ') + ' notes…', ...plain] : plain;
  const [reduce, setReduce] = useState(false);
  const [step, setStep] = useState(0);
  const fill = useRef(new Animated.Value(0)).current;
  const drops = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled?.().then(value => { if (alive) setReduce(!!value); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (reduce) { fill.setValue(0.6); return; }
    const loops = [
      Animated.loop(Animated.sequence([
        Animated.timing(fill, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.delay(350),
        Animated.timing(fill, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])),
      ...drops.map((drop, i) => Animated.loop(Animated.sequence([
        Animated.delay(i * 260),
        Animated.timing(drop, { toValue: 1, duration: 780, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(drop, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]))),
    ];
    loops.forEach(loop => loop.start());
    return () => loops.forEach(loop => loop.stop());
  }, [reduce]);

  useEffect(() => {
    if (steps.length < 2) return;
    const timer = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => {
        setStep(value => (value + 1) % steps.length);
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      });
    }, 1900);
    return () => clearInterval(timer);
  }, [steps.length]);

  const label = steps[step % Math.max(1, steps.length)] ?? '';
  return <View testID={testID} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityLiveRegion="polite"
    style={{ alignItems: 'center', gap: 10, paddingVertical: 14 }}>
    <View style={{ width: 120, height: 128, alignItems: 'center', direction: 'ltr' }}>
      {motifs.length ? <FlavorFall motifs={motifs} still={reduce} /> : espresso ? <EspressoPull still={reduce} /> : <>
      {/* Dripper */}
      <View style={{ width: 66, height: 0, borderTopWidth: 26, borderTopColor: colors.teal, borderLeftWidth: 14, borderLeftColor: 'transparent', borderRightWidth: 14, borderRightColor: 'transparent' }} />
      <View style={{ width: 10, height: 6, backgroundColor: colors.teal, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }} />
      {/* Drops */}
      <View style={{ height: 30, width: 12 }}>
        {drops.map((drop, i) => <Animated.View key={i} style={{ position: 'absolute', left: 3, top: 0, width: 6, height: 9, borderRadius: 4, backgroundColor: COFFEE,
          opacity: reduce ? (i === 0 ? 1 : 0) : drop.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ translateY: reduce ? 8 : drop.interpolate({ inputRange: [0, 1], outputRange: [0, 26] }) }] }} />)}
      </View>
      </>}
      <Steam active={!reduce && !motifs.length && !espresso} x={60} y={70} spread={52} color={colors.muted} />
      {/* Cup with rising coffee */}
      <View style={{ width: CUP, height: CUP_HEIGHT }}>
        <View style={{ width: CUP, height: CUP_HEIGHT, borderWidth: 3, borderColor: colors.ink, borderTopWidth: 0, borderBottomLeftRadius: 22, borderBottomRightRadius: 22, overflow: 'hidden', backgroundColor: colors.paper }}>
          <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: CUP_HEIGHT, backgroundColor: COFFEE,
            transform: [{ translateY: fill.interpolate({ inputRange: [0, 1], outputRange: [CUP_HEIGHT, 8] }) }] }}>
            <View style={{ height: 4, backgroundColor: '#C99A6B', opacity: 0.7 }} />
          </Animated.View>
        </View>
        <View style={{ position: 'absolute', right: -15, top: 12, width: 16, height: 24, borderWidth: 3, borderLeftWidth: 0, borderColor: colors.ink, borderTopRightRadius: 12, borderBottomRightRadius: 12 }} />
      </View>
    </View>
    <Animated.View style={{ opacity: fade, minHeight: 24, paddingHorizontal: 12 }}>
      <Txt style={{ fontSize: 14, fontWeight: '600', color: colors.ink, textAlign: 'center', writingDirection: ar ? 'rtl' : 'ltr' }}>{label}</Txt>
    </Animated.View>
  </View>;
}
