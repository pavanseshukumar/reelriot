import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { T } from '@/components/ui/text';
import { initialOf } from '@/lib/profile';
import { inkOn } from '@/lib/teams';
import { color, font, radius, space } from '@/theme/tokens';

/** 1st, 2nd, 3rd, 4th… */
export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

/** Re-renders every `ms` while `on`, and returns the time. */
export function useNow(on: boolean, ms = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return now;
}

/** A player's initial on their colour. Faded when they've dropped out. */
export function PlayerDot({
  name,
  tint,
  size = 36,
  away = false,
}: {
  name: string;
  tint: string;
  size?: number;
  away?: boolean;
}) {
  return (
    <View
      style={[
        styles.dot,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: tint, opacity: away ? 0.35 : 1 },
      ]}>
      <T style={{ fontFamily: font.display, fontSize: size * 0.46, lineHeight: size * 0.6, color: inkOn(tint) }}>
        {initialOf(name)}
      </T>
    </View>
  );
}

/** Up to `max` dots, overlapping, with "+n" for the rest. */
export function DotStack({
  people,
  size = 22,
  max = 5,
}: {
  people: { id: string; name: string; color: string }[];
  size?: number;
  max?: number;
}) {
  const shown = people.slice(0, max);
  return (
    <View style={styles.stack}>
      {shown.map((p, i) => (
        <View key={p.id} style={[styles.ring, { marginLeft: i ? -size / 3 : 0, borderRadius: size }]}>
          <PlayerDot name={p.name} tint={p.color} size={size} />
        </View>
      ))}
      {people.length > max && (
        <T variant="caption" tone="muted" style={styles.more}>
          +{people.length - max}
        </T>
      )}
    </View>
  );
}

/** A small rounded tag, e.g. "Host" or "You". */
export function Tag({ label, tone = 'muted' }: { label: string; tone?: 'muted' | 'accent' }) {
  return (
    <View style={[styles.tag, tone === 'accent' && styles.tagAccent]}>
      <T variant="label" style={[styles.tagText, { color: tone === 'accent' ? color.accent : color.textMuted }]}>
        {label}
      </T>
    </View>
  );
}

/** Drains from full to empty by `endsAt`; turns coral for the last few seconds. */
export function TimerBar({ startedAt, endsAt, now }: { startedAt: number; endsAt: number; now: number }) {
  const total = Math.max(1, endsAt - startedAt);
  const fill = useSharedValue(Math.max(0, Math.min(1, (endsAt - now) / total)));
  useEffect(() => {
    const left = Math.max(0, endsAt - Date.now());
    fill.set(Math.max(0, Math.min(1, left / total)));
    fill.set(withTiming(0, { duration: left, easing: Easing.linear }));
  }, [endsAt, total, fill]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.get() }] }));
  const seconds = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const urgent = seconds <= 3;
  return (
    <View style={styles.timer} accessibilityLabel={`${seconds} seconds left`} accessibilityLiveRegion="polite">
      <View style={styles.track}>
        <Animated.View style={[styles.fill, { backgroundColor: urgent ? color.accent : color.text }, style]} />
      </View>
      <T variant="number" style={[styles.seconds, urgent && { color: color.accent }]}>
        {seconds}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { alignItems: 'center', justifyContent: 'center' },
  stack: { flexDirection: 'row', alignItems: 'center' },
  ring: { borderWidth: 2, borderColor: color.surface },
  more: { marginLeft: space.xs },
  tag: {
    paddingHorizontal: space.sm,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.lineStrong,
    justifyContent: 'center',
  },
  tagAccent: { borderColor: `${color.accent}66`, backgroundColor: `${color.accent}14` },
  tagText: { fontSize: 10, lineHeight: 14, letterSpacing: 1.2 },
  timer: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: color.line, overflow: 'hidden' },
  fill: { flex: 1, borderRadius: 4, transformOrigin: 'left' },
  seconds: { minWidth: 28, textAlign: 'right' },
});
