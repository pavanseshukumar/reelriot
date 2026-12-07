import { Clapperboard, Film, Music, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import type { Measure } from '@/components/brand/splash-state';
import { T } from '@/components/ui/text';
import { color } from '@/theme/tokens';

/** The icons that morph through the centre, in order, each in one of the pastel tints. */
const ICONS: [LucideIcon, string][] = [
  [Clapperboard, '#C9B8FF'],
  [Film, '#FFB3D1'],
  [Music, '#A9D8FF'],
];
const TINTS = ICONS.map(([, t]) => t);

// Timeline (ms). `p` runs 0 → ICONS.length + 1: icon i is centred at p = i + 1, the logo at the end.
const FIRST_IN = 550;
const HOLD = 450;
const MORPH = 750;
const LOGO_HOLD = 600;
const FLY = 850;
const REVEAL = 800;

const LOGO_AT = FIRST_IN + ICONS.length * HOLD + ICONS.length * MORPH;
const FLY_AT = LOGO_AT + LOGO_HOLD;

const smooth = Easing.inOut(Easing.cubic);

/** One icon: grows in from small as the previous one leaves, then swells and fades as the next arrives. */
function MorphIcon({
  p,
  index,
  Icon,
  tint,
}: {
  p: SharedValue<number>;
  index: number;
  Icon: LucideIcon;
  tint: string;
}) {
  const style = useAnimatedStyle(() => {
    const at = [index, index + 1, index + 2];
    return {
      opacity: interpolate(p.value, at, [0, 1, 0], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(p.value, at, [0.6, 1, 1.25], Extrapolation.CLAMP) },
        { rotate: `${interpolate(p.value, at, [-14, 0, 14], Extrapolation.CLAMP)}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[styles.stage, style]}>
      <Icon size={56} color={tint} strokeWidth={1.7} />
    </Animated.View>
  );
}

type Props = {
  /** 0 → 1 as the splash hands over to the app; also fades the home content in. */
  reveal: SharedValue<number>;
  /** Measures where the home screen's title sits, if it is on screen. Without one, the logo fades instead. */
  findTarget: Measure;
  onDone: () => void;
};

/**
 * Plays over the app right after the native splash (same background, so the handoff is invisible).
 * Three movie icons morph through the centre, the REELRIOT logo grows out of the same spot, then it
 * glides up to its place in the home-screen header while the home content rises in. Tap to skip.
 */
export function AnimatedSplash({ reveal, findTarget, onDone }: Props) {
  const p = useSharedValue(0);
  const fly = useSharedValue(0);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const fadeWord = useSharedValue(0);
  const wordRef = useRef<ComponentRef<typeof View>>(null);
  const finished = useRef(false);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    reveal.set(1);
    onDone();
  }, [reveal, onDone]);

  useEffect(() => {
    const steps: number[] = [withTiming(1, { duration: FIRST_IN, easing: Easing.out(Easing.cubic) })];
    for (let i = 1; i <= ICONS.length; i++) {
      steps.push(withDelay(HOLD, withTiming(i + 1, { duration: MORPH, easing: smooth })));
    }
    p.set(withSequence(...steps));

    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(
      setTimeout(
        () =>
          findTarget((target) => {
            const handOver = (revealAt: number) =>
              timers.push(
                setTimeout(() => {
                  reveal.set(withTiming(1, { duration: REVEAL, easing: Easing.out(Easing.cubic) }));
                  timers.push(setTimeout(finish, REVEAL + 50));
                }, revealAt),
              );
            const word = wordRef.current;
            if (!target || !word) {
              fadeWord.set(withTiming(1, { duration: REVEAL, easing: smooth }));
              handOver(0);
              return;
            }
            // Both titles are measured the same way, on screen, while this one is at rest (full size, not moved).
            word.measureInWindow((x, y) => {
              dx.set(target.x - x);
              dy.set(target.y - y);
              fly.set(withTiming(1, { duration: FLY, easing: smooth }));
              // The content rises only once the title has landed and settled.
              handOver(FLY + 80);
            });
          }),
        FLY_AT,
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, [p, fly, dx, dy, fadeWord, reveal, findTarget, finish]);

  const backdrop = useAnimatedStyle(() => ({ opacity: 1 - reveal.value }));

  const ring = useAnimatedStyle(() => {
    const n = ICONS.length;
    // A soft swell during every morph, settling while each icon holds.
    const swell = Math.sin(Math.PI * (p.value % 1));
    return {
      opacity: interpolate(p.value, [0, 1, n, n + 1], [0, 0.35, 0.35, 0], Extrapolation.CLAMP),
      borderColor: interpolateColor(Math.min(Math.max(p.value, 1), n), [1, 2, 3], TINTS),
      transform: [{ scale: 1 + 0.12 * swell }],
    };
  });

  const n = ICONS.length;
  const logo = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [n, n + 1], [0, 1], Extrapolation.CLAMP) * (1 - fadeWord.value),
    transform: [{ scale: interpolate(p.value, [n, n + 1], [0.82, 1], Extrapolation.CLAMP) }],
  }));
  const word = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.value * fly.value }, { translateY: dy.value * fly.value }],
  }));
  const tag = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [n + 0.4, n + 1], [0, 1], Extrapolation.CLAMP) * (1 - Math.min(1, fly.value * 2.5)),
  }));


  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root]} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="ReelRiot. Tap to skip."
        onPress={finish}
        style={styles.center}>
        <Animated.View style={[styles.ring, ring]} />
        {ICONS.map(([Icon, tint], i) => (
          <MorphIcon key={tint} p={p} index={i} Icon={Icon} tint={tint} />
        ))}
        <Animated.View style={[styles.logo, logo]}>
          <Animated.View style={word}>
            <View ref={wordRef} collapsable={false}>
              <T variant="hero">
                Reel
                <T variant="hero" tone="accent">
                  Riot
                </T>
              </T>
            </View>
          </Animated.View>
          <Animated.View style={tag}>
            <T variant="caption" tone="muted" style={styles.tagText}>
              Telugu movie party games
            </T>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 10 },
  backdrop: { backgroundColor: color.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stage: { position: 'absolute', width: 120, height: 120, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 112, height: 112, borderRadius: 56, borderWidth: 1.5 },
  logo: { alignItems: 'center' },
  tagText: { letterSpacing: 1.2, marginTop: 2 },
});
