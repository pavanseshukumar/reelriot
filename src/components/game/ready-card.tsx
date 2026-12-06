import { Play } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Button } from '@/components/ui/button';
import { T } from '@/components/ui/text';
import type { Team } from '@/lib/teams';
import { color, radius, space } from '@/theme/tokens';

import { TeamBadge } from './team-badge';

/**
 * Comes before every timed turn so pass-the-phone works:
 * the puzzle stays hidden until the right team taps Start.
 */
export function ReadyCard({
  heading,
  team,
  solo,
  hint,
  seconds,
  accent = color.accent,
  onStart,
  extra,
  disabled = false,
  startLabel = 'Start',
}: {
  heading: string;
  team: Team;
  solo: boolean;
  /** Says something about the puzzle without giving it away. */
  hint: string;
  seconds: number;
  accent?: string;
  onStart: () => void;
  extra?: ReactNode;
  /** e.g. while a clip is still loading. */
  disabled?: boolean;
  startLabel?: string;
}) {
  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.card}>
      <T variant="label" style={{ color: accent }}>
        {heading}
      </T>
      {!solo && (
        <View style={styles.team}>
          <TeamBadge team={team} size={56} />
          <View style={styles.flex}>
            <T variant="caption" tone="muted">
              Pass the phone to
            </T>
            <T variant="display" numberOfLines={2}>
              {team.name}
            </T>
          </View>
        </View>
      )}
      <T variant="body" tone="dim">
        {hint}
      </T>
      <View style={styles.meta}>
        {seconds > 0 ? (
          <>
            <T variant="number">{seconds}s</T>
            <T variant="caption" tone="muted">
              on the clock
            </T>
          </>
        ) : (
          <T variant="bodyStrong" tone="dim">
            No clock: take your time
          </T>
        )}
      </View>
      <Button
        size="hero"
        label={startLabel}
        disabled={disabled}
        fill
        onPress={onStart}
        icon={<Play size={22} color={color.accentInk} fill={color.accentInk} />}
      />
      {extra}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.lg,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  team: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  flex: { flex: 1 },
  meta: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
});
