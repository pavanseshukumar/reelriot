import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Polygon } from 'react-native-svg';

import { color, radius } from '@/theme/tokens';

/** Resting tilt, so the button looks tossed onto the screen. It never moves; only the die does. */
const TILT = -10;
/** When the faces change during a roll (ms): fast at first, slowing to a stop. */
const FLIPS = [0, 70, 140, 220, 310, 410, 530, 660];
const ROLL_MS = 900;

/** Pip spots per number, in a face's own 0..1 square. */
const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.27, 0.5], [0.27, 0.75], [0.73, 0.25], [0.73, 0.5], [0.73, 0.75]],
};

/**
 * Isometric cube in a 40×40 box. Each face is the unit square mapped by an SVG matrix
 * (u-axis, v-axis, origin), so its pips squash into the right perspective for free.
 */
const FACES = {
  top: { points: '20,4 35,12.5 20,21 5,12.5', matrix: 'matrix(15 -8.5 15 8.5 5 12.5)', fill: '#FFF7F0' },
  left: { points: '5,12.5 20,21 20,38 5,29.5', matrix: 'matrix(15 8.5 0 17 5 12.5)', fill: '#F3DACB' },
  right: { points: '20,21 35,12.5 35,29.5 20,38', matrix: 'matrix(15 -8.5 0 17 20 21)', fill: '#E3BBA5' },
} as const;

type Throw = { top: number; left: number; right: number };

const pick = (from: number[]) => from[Math.floor(Math.random() * from.length)];

/** Three faces that can really meet at a corner: opposite faces add to 7, so none of them pair up. */
function throwDie(): Throw {
  const all = [1, 2, 3, 4, 5, 6];
  const top = pick(all);
  const left = pick(all.filter((n) => n !== top && n !== 7 - top));
  const right = pick(all.filter((n) => ![top, 7 - top, left, 7 - left].includes(n)));
  return { top, left, right };
}

function Die({ faces }: { faces: Throw }) {
  return (
    <Svg width={40} height={40} viewBox="0 0 40 40">
      {(Object.keys(FACES) as (keyof typeof FACES)[]).map((k) => {
        const f = FACES[k];
        return (
          <G key={k}>
            <Polygon points={f.points} fill={f.fill} stroke={f.fill} strokeWidth={1.5} strokeLinejoin="round" />
            <G transform={f.matrix}>
              {PIPS[faces[k]].map(([x, y]) => (
                <Circle key={`${x}-${y}`} cx={x} cy={y} r={0.1} fill={color.accentInk} />
              ))}
            </G>
          </G>
        );
      })}
    </Svg>
  );
}

type Props = { onRolled: () => void; style?: StyleProp<ViewStyle> };

/** Floating dice button: a tap shakes the die and shuffles its faces, then calls onRolled. */
export function DiceButton({ onRolled, style }: Props) {
  const [faces, setFaces] = useState<Throw>({ top: 5, left: 3, right: 1 });
  const [rolling, setRolling] = useState(false);
  const shakeX = useSharedValue(0);
  const hopY = useSharedValue(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const dieStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }, { translateY: hopY.value }],
  }));

  const roll = () => {
    if (rolling) return;
    setRolling(true);
    const t = (to: number, duration: number) => withTiming(to, { duration });
    shakeX.set(withSequence(t(-4, 60), t(4, 80), t(-4, 90), t(3, 110), t(-2, 130), t(1, 150), withSpring(0)));
    hopY.set(withSequence(t(-6, 120), t(0, 120), t(-4, 140), t(0, 140), t(-2, 160), withSpring(0)));

    timers.current = FLIPS.map((ms) => setTimeout(() => setFaces(throwDie()), ms));
    timers.current.push(
      setTimeout(() => {
        setRolling(false);
        onRolled();
      }, ROLL_MS),
    );
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Surprise me: roll for a random game"
      accessibilityState={{ busy: rolling }}
      onPress={roll}
      style={({ pressed }) => [styles.button, pressed && !rolling && styles.pressed, style]}>
      <Animated.View style={dieStyle}>
        <Die faces={faces} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 64,
    height: 64,
    borderRadius: radius.md + 2,
    backgroundColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: `${TILT}deg` }],
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  pressed: { opacity: 0.9 },
});
