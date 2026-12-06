import { createContext, useContext } from 'react';
import { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

export type Point = { x: number; y: number };
/** Reports where something sits on screen right now (null if it can't be measured). */
export type Measure = (done: (at: Point | null) => void) => void;

/**
 * Links the animated splash to the home screen:
 * - the home screen registers a way to measure its REELRIOT title, so the splash title can fly there.
 *   It is measured at the moment of the fly: an early measurement can catch the screen mid-layout;
 * - `reveal` runs 0 → 1 as the splash hands over, and the home content fades in along with it.
 */
type SplashState = {
  reveal: SharedValue<number> | null;
  registerTitle: (measure: Measure | null) => void;
};

export const SplashContext = createContext<SplashState>({ reveal: null, registerTitle: () => {} });

export const useSplash = () => useContext(SplashContext);

/** Each step starts a little later than the one before, so sections rise in one after another. */
const STAGGER = 0.12;
const SPAN = 0.5;

/**
 * For the home title: hidden while the splash title flies in on top of it, shown the moment it has landed,
 * so the title is never seen twice.
 */
export function useLandedStyle() {
  const { reveal } = useSplash();
  return useAnimatedStyle(() => ({ opacity: !reveal || reveal.value > 0 ? 1 : 0 }));
}

/** Fade-and-rise style for home content, driven by the splash handover. Order 0 comes first (max 4). */
export function useRevealStyle(order: number) {
  const { reveal } = useSplash();
  return useAnimatedStyle(() => {
    const r = reveal ? reveal.value : 1;
    const start = order * STAGGER;
    const o = interpolate(r, [start, start + SPAN], [0, 1], Extrapolation.CLAMP);
    return { opacity: o, transform: [{ translateY: (1 - o) * 18 }] };
  });
}
