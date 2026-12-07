import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** Row height used until a row has measured itself. */
const FALLBACK = 76;
/** Vertical travel (points) that lifts a row; it beats the page scroll's own slop, so rows win. */
const LIFT_AFTER = 6;
const SETTLE_MS = 180;

type Heights = Record<string, number>;

/** Top of `id` when the rows stack in `order`. */
function topOf(order: string[], heights: Heights, id: string, gap: number) {
  'worklet';
  let y = 0;
  for (const o of order) {
    if (o === id) return y;
    y += (heights[o] ?? FALLBACK) + gap;
  }
  return y;
}

function totalOf(order: string[], heights: Heights, gap: number) {
  'worklet';
  let y = 0;
  for (const o of order) y += (heights[o] ?? FALLBACK) + gap;
  return Math.max(0, y - gap);
}

type Shared = {
  order: SharedValue<string[]>;
  heights: SharedValue<Heights>;
  active: SharedValue<string | null>;
  /** 1 while rows should glide to their slots (during a drag and just after the drop). */
  motion: SharedValue<number>;
};

type Props = {
  ids: string[];
  gap: number;
  /** Called once per drag, on drop, with the row's old and new index. */
  onMove: (from: number, to: number) => void;
  /** True while a row is held, so the page can stop scrolling under it. */
  onDragChange?: (dragging: boolean) => void;
  renderItem: (id: string, index: number, lifted: boolean) => ReactNode;
};

/**
 * A vertical list whose rows can be dragged into a new order from anywhere on the row. Rows may
 * differ in height. The order lives on the UI thread during a drag and is handed back through
 * `onMove` on drop. Rows should still offer their own buttons (e.g. arrows) for screen readers.
 */
export function DragList({ ids, gap, onMove, onDragChange, renderItem }: Props) {
  const order = useSharedValue(ids);
  const heights = useSharedValue<Heights>({});
  const active = useSharedValue<string | null>(null);
  const motion = useSharedValue(0);
  // the order shown while dragging, so the rung numbers follow the finger
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const [lifted, setLifted] = useState<string | null>(null);
  const [drops, setDrops] = useState(0);

  // follow the parent's order (an arrow move, or a refused drop), gliding rows to their new slots
  useEffect(() => {
    const now = order.value;
    if (now.length === ids.length && now.every((id, i) => id === ids[i])) return;
    motion.value = 1;
    order.value = ids;
    motion.value = withDelay(SETTLE_MS + 120, withTiming(0, { duration: 0 }));
  }, [ids, drops, order, motion]);

  const shown = dragOrder ?? ids;
  const shared: Shared = { order, heights, active, motion };

  const box = useAnimatedStyle(() => ({ height: totalOf(order.value, heights.value, gap) }));

  const pickUp = (id: string) => {
    setLifted(id);
    onDragChange?.(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };
  const shift = (next: string[]) => {
    setDragOrder(next);
    Haptics.selectionAsync().catch(() => {});
  };
  const drop = (from: number, to: number) => {
    setLifted(null);
    setDragOrder(null);
    setDrops((n) => n + 1);
    onDragChange?.(false);
    if (from !== to) onMove(from, to);
  };

  return (
    <Animated.View style={box}>
      {ids.map((id) => {
        const index = shown.indexOf(id);
        return (
          <Row
            key={id}
            id={id}
            gap={gap}
            shared={shared}
            onPickUp={pickUp}
            onShift={shift}
            onDrop={drop}>
            {renderItem(id, index, lifted === id)}
          </Row>
        );
      })}
    </Animated.View>
  );
}

type RowProps = {
  id: string;
  gap: number;
  shared: Shared;
  children: ReactNode;
  onPickUp: (id: string) => void;
  onShift: (order: string[]) => void;
  onDrop: (from: number, to: number) => void;
};

function Row({ id, gap, shared, children, onPickUp, onShift, onDrop }: RowProps) {
  const { order, heights, active, motion } = shared;
  const startTop = useSharedValue(0);
  const startTranslation = useSharedValue(0);
  const dragY = useSharedValue(0);
  const from = useSharedValue(0);

  const pan = usePanGesture({
    activeOffsetY: [-LIFT_AFTER, LIFT_AFTER],
    // a sideways swipe is not a drag
    failOffsetX: [-24, 24],
    onActivate: (e) => {
      'worklet';
      if (active.value !== null) return;
      from.value = order.value.indexOf(id);
      startTop.value = topOf(order.value, heights.value, id, gap);
      startTranslation.value = e.translationY;
      dragY.value = startTop.value;
      motion.set(1);
      active.set(id);
      scheduleOnRN(onPickUp, id);
    },
    onUpdate: (e) => {
      'worklet';
      if (active.value !== id) return;
      const h = heights.value[id] ?? FALLBACK;
      const max = totalOf(order.value, heights.value, gap) - h;
      const y = Math.min(max, Math.max(0, startTop.value + e.translationY - startTranslation.value));
      dragY.value = y;

      // the held row goes after every other row whose slot midpoint it has passed
      const rest = order.value.filter((o) => o !== id);
      let to = 0;
      let acc = 0;
      for (const o of rest) {
        const oh = heights.value[o] ?? FALLBACK;
        if (y > acc + (oh + gap) / 2) {
          to++;
          acc += oh + gap;
        } else break;
      }
      if (to !== order.value.indexOf(id)) {
        const next = rest.slice();
        next.splice(to, 0, id);
        order.set(next);
        scheduleOnRN(onShift, next);
      }
    },
    onFinalize: () => {
      'worklet';
      if (active.value !== id) return;
      const to = order.value.indexOf(id);
      active.set(null);
      // keep gliding while the dropped row settles, then go back to snapping
      motion.set(withDelay(SETTLE_MS + 120, withTiming(0, { duration: 0 })));
      scheduleOnRN(onDrop, from.value, to);
    },
  });

  const style = useAnimatedStyle(() => {
    const lifted = active.value === id;
    const y = topOf(order.value, heights.value, id, gap);
    return {
      zIndex: lifted ? 10 : 0,
      transform: [
        { translateY: lifted ? dragY.value : motion.value ? withTiming(y, { duration: SETTLE_MS }) : y },
        { scale: withSpring(lifted ? 1.03 : 1, { duration: 220 }) },
      ],
    };
  });

  const measure = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    heights.modify((all) => {
      'worklet';
      return all[id] === h ? all : { ...all, [id]: h };
    });
  };

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.row, style]} onLayout={measure}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 0, right: 0, top: 0 },
});
