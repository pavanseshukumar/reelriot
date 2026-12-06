import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { T } from '@/components/ui/text';
import type { Movie } from '@/data';
import type { RoundRecord } from '@/lib/game';
import type { Team } from '@/lib/teams';
import { color, font, radius, space } from '@/theme/tokens';

import { TeamBadge } from './team-badge';

export function movieLine(movie: Movie | null | undefined) {
  if (!movie) return '';
  return [movie.year, movie.lead, movie.director && `dir. ${movie.director}`].filter(Boolean).join(' · ');
}

/** The reveal card at the end of a round: who got it, the answer, the points. */
export function RoundReveal({
  result,
  teams,
  solo,
  answer,
  detail,
  children,
}: {
  result: RoundRecord;
  teams: Team[];
  solo: boolean;
  answer: string;
  detail?: string;
  children?: ReactNode;
}) {
  const winner = teams.find((t) => t.id === result.teamId);
  const solved = result.outcome === 'solved';
  const headline = solved
    ? solo
      ? 'Got it!'
      : `${winner?.name ?? 'Someone'} got it!`
    : result.outcome === 'revealed'
      ? 'Revealed'
      : 'Nobody got it';

  return (
    <Animated.View entering={ZoomIn.springify()} style={styles.card}>
      <T variant="label" style={{ color: solved ? '#86EFAC' : color.textMuted }}>
        {headline}
      </T>
      {children}
      {!!answer && (
        <T variant="hero" style={styles.center}>
          {answer}
        </T>
      )}
      {!!detail && (
        <T variant="body" tone="dim" style={styles.center}>
          {detail}
        </T>
      )}
      {solved && (
        <View style={styles.points}>
          {winner && !solo && <TeamBadge team={winner} />}
          <T style={styles.num}>+{result.points}</T>
          {result.steal && (
            <T variant="label" tone="accent">
              Steal
            </T>
          )}
        </View>
      )}
    </Animated.View>
  );
}

/** Round records → rows for the final results breakdown. */
export function breakdownRows(history: RoundRecord[]) {
  return history.map((r, i) => ({
    key: `${i}`,
    label: `${r.round}. ${r.label}`,
    detail: r.outcome === 'solved' ? (r.steal ? 'Stolen' : 'Solved') : r.outcome === 'revealed' ? 'Revealed' : 'Unsolved',
    teamId: r.teamId,
    points: r.points,
  }));
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: space.md,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  center: { textAlign: 'center' },
  points: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  num: { fontFamily: font.display, fontSize: 48, lineHeight: 54, color: color.accent, fontVariant: ['tabular-nums'] },
});
