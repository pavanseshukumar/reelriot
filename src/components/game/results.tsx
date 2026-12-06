import { Crown } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button } from '@/components/ui/button';
import { T } from '@/components/ui/text';
import { ranked, type Team } from '@/lib/teams';
import { color, radius, space } from '@/theme/tokens';

import { TeamBadge } from './team-badge';

export type BreakdownRow = { key: string; label: string; detail: string; teamId: string | null; points: number };

/** Final results: podium, then a per-round breakdown. */
export function Results({
  teams,
  rows,
  onNewGame,
  onExit,
  accent = color.accent,
}: {
  teams: Team[];
  rows: BreakdownRow[];
  onNewGame: () => void;
  onExit: () => void;
  accent?: string;
}) {
  const order = ranked(teams);
  const top = order[0];
  const tie = order.length > 1 && order[1].score === top.score;
  const byId = new Map(teams.map((t) => [t.id, t]));

  return (
    <View style={styles.wrap}>
      <Animated.View entering={FadeInDown.duration(320)} style={styles.winner}>
        <Crown size={36} color={accent} />
        <T variant="label" style={{ color: accent }}>
          {teams.length === 1 ? 'Final score' : tie ? "It's a tie" : 'Winner'}
        </T>
        <T variant="hero" style={styles.center}>
          {teams.length === 1 ? `${top.score} pts` : tie ? 'Rematch?' : top.name}
        </T>
      </Animated.View>

      {teams.length > 1 && (
        <View style={styles.list}>
          {order.map((t, i) => (
            <Animated.View key={t.id} entering={FadeInDown.delay(120 + i * 80)} style={styles.rank}>
              <T variant="number" tone="muted" style={styles.place}>
                {i + 1}
              </T>
              <TeamBadge team={t} />
              <T variant="bodyStrong" style={styles.flex} numberOfLines={1}>
                {t.name}
              </T>
              <T variant="number">{t.score}</T>
            </Animated.View>
          ))}
        </View>
      )}

      {rows.length > 0 && (
        <View style={styles.list}>
          <T variant="label" tone="muted">
            Round by round
          </T>
          {rows.map((r) => {
            const team = r.teamId ? byId.get(r.teamId) : null;
            return (
              <View key={r.key} style={styles.round}>
                <View style={styles.flex}>
                  <T variant="bodyStrong" numberOfLines={1}>
                    {r.label}
                  </T>
                  <T variant="caption" tone="muted">
                    {r.detail}
                  </T>
                </View>
                {team && <TeamBadge team={team} size={24} />}
                <T variant="number" tone={r.points > 0 ? 'default' : 'muted'}>
                  {r.points > 0 ? `+${r.points}` : '0'}
                </T>
              </View>
            );
          })}
        </View>
      )}

      <Button size="lg" label="New game" fill onPress={onNewGame} />
      <Button size="lg" variant="secondary" label="Back to games" fill onPress={onExit} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xl },
  winner: {
    alignItems: 'center',
    gap: space.sm,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  center: { textAlign: 'center' },
  list: { gap: space.sm },
  rank: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },
  place: { width: 20 },
  round: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  flex: { flex: 1 },
});
