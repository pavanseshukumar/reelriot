import { Crown, Trophy, Zap } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { Button } from '@/components/ui/button';
import { T } from '@/components/ui/text';
import { inkOn } from '@/lib/teams';
import { isLastRound, RESULTS_MS, standings, type Room, type Standing } from '@/party/room';
import { color, font, radius, space } from '@/theme/tokens';

import { ordinal, PlayerDot, useNow } from './bits';
import { PausedCard } from './pause';

/** Which row is "you": your own row in solo, your team's in teams. */
function mineId(room: Room, me: string) {
  return room.settings.mode === 'teams' ? (room.players.find((p) => p.id === me)?.teamId ?? null) : me;
}

/** Between rounds: the answer, then the table so far with what each row just scored. */
export function StandingsView({ room, me, onResume }: { room: Room; me: string; onResume: () => void }) {
  const rows = standings(room);
  const best = Math.max(1, ...rows.map((r) => r.total));
  const mine = mineId(room, me);
  const paused = room.pausedAt != null;
  const now = useNow(!paused, 500);
  const left = Math.max(0, Math.ceil((room.phaseAt + RESULTS_MS - now) / 1000));
  const answer = room.answers[room.index];
  // Speed bonuses are per player, so they're shown in solo only.
  const bonuses = room.settings.mode === 'solo' ? (room.bonuses[room.index] ?? {}) : {};

  return (
    <View style={styles.wrap}>
      {answer && (
        <Animated.View entering={FadeIn.duration(300)} style={styles.answer}>
          <T variant="label" tone="muted">
            The answer
          </T>
          <T variant="title" style={styles.center}>
            {answer}
          </T>
        </Animated.View>
      )}
      {paused && <PausedCard room={room} me={me} onResume={onResume} />}
      <View style={styles.rows}>
        {rows.map((r, i) => (
          <Animated.View key={r.id} entering={FadeInDown.delay(i * 70).duration(300)} layout={LinearTransition}>
            <Row row={r} best={best} mine={r.id === mine} bonus={bonuses[r.id] ?? 0} />
          </Animated.View>
        ))}
      </View>
      {!paused && (
        <T variant="caption" tone="muted" style={styles.center}>
          {isLastRound(room) ? 'Final results' : 'Next round'} in {left}…
        </T>
      )}
    </View>
  );
}

function Row({ row, best, mine, bonus }: { row: Standing; best: number; mine: boolean; bonus: number }) {
  return (
    <View style={[styles.row, mine && styles.rowMine]}>
      <T variant="number" tone="muted" style={styles.rank}>
        {row.rank}
      </T>
      <PlayerDot name={row.name} tint={row.color} size={34} />
      <View style={styles.flex}>
        <View style={styles.nameLine}>
          <T variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
            {row.name}
          </T>
          {row.last > 0 && (
            <T variant="caption" style={styles.gain}>
              +{row.last}
            </T>
          )}
          {bonus > 0 && (
            <View style={styles.speed} accessibilityLabel={`Including a ${bonus} point speed bonus`}>
              <Zap size={12} color={color.accent} />
              <T variant="caption" tone="accent">
                {bonus}
              </T>
            </View>
          )}
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${(row.total / best) * 100}%`, backgroundColor: row.color }]} />
        </View>
      </View>
      <T variant="number">{row.total}</T>
    </View>
  );
}

/** The end: the winner up top, everyone's place below, and what's next. */
export function FinalView({
  room,
  me,
  isHost,
  onAgain,
  onChangeGame,
  onLeave,
}: {
  room: Room;
  me: string;
  isHost: boolean;
  onAgain: () => void;
  onChangeGame: () => void;
  onLeave: () => void;
}) {
  const rows = standings(room);
  const winners = rows.filter((r) => r.rank === 1);
  const mine = mineId(room, me);
  const myRow = rows.find((r) => r.id === mine);
  const teams = room.settings.mode === 'teams';
  const tie = winners.length > 1;
  const headline = tie
    ? "It's a tie!"
    : winners[0]?.id === mine
      ? teams
        ? 'Your team wins!'
        : 'You win!'
      : `${winners[0]?.name} wins!`;
  const hostName = room.players.find((p) => p.id === room.hostId)?.name ?? 'the host';

  return (
    <View style={styles.wrap}>
      <View style={styles.hero}>
        <Animated.View entering={ZoomIn.duration(400)} style={styles.trophy}>
          <Trophy size={44} color={color.accentInk} strokeWidth={2} />
        </Animated.View>
        <Animated.View entering={FadeIn.delay(200).duration(400)} style={styles.heroText}>
          <T variant="label" tone="accent">
            Final results
          </T>
          <T variant="hero" style={styles.center}>
            {headline}
          </T>
          {myRow && (
            <T variant="body" tone="dim">
              {teams ? 'Your team came' : 'You came'} {ordinal(myRow.rank)} with {myRow.total} points
            </T>
          )}
        </Animated.View>
      </View>

      <View style={styles.rows}>
        {rows.map((r, i) => (
          <Animated.View
            key={r.id}
            entering={FadeInDown.delay(300 + i * 90).duration(320)}
            style={[styles.finalRow, r.rank === 1 && { borderColor: r.color }, r.id === mine && styles.rowMine]}>
            <View style={[styles.place, r.rank === 1 && { backgroundColor: r.color }]}>
              {r.rank === 1 ? (
                <Crown size={16} color={inkOn(r.color)} strokeWidth={2.5} />
              ) : (
                <T style={styles.placeText}>{r.rank}</T>
              )}
            </View>
            <PlayerDot name={r.name} tint={r.color} size={34} />
            <T variant="bodyStrong" style={styles.flex} numberOfLines={1}>
              {r.name}
            </T>
            <T variant="number">{r.total}</T>
          </Animated.View>
        ))}
      </View>

      <View style={styles.actions}>
        {isHost ? (
          <>
            <Button size="hero" fill label="Play again" onPress={onAgain} />
            <Button variant="secondary" size="lg" fill label="Change game" onPress={onChangeGame} />
          </>
        ) : (
          <T variant="caption" tone="muted" style={styles.center}>
            {hostName} can start another game from here.
          </T>
        )}
        <Button variant="secondary" size="lg" fill label="Leave the room" onPress={onLeave} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xl },
  answer: {
    alignItems: 'center',
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  center: { textAlign: 'center' },
  rows: { gap: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  rowMine: { borderColor: `${color.accent}99` },
  rank: { width: 22, textAlign: 'center' },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  gain: { fontFamily: font.bold, color: '#4ADE80' },
  speed: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  track: { height: 6, borderRadius: 3, backgroundColor: color.line, marginTop: 6, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  hero: { alignItems: 'center', gap: space.lg, paddingTop: space.lg },
  trophy: {
    width: 88,
    height: 88,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.accent,
    transform: [{ rotate: '-8deg' }],
  },
  heroText: { alignItems: 'center', gap: space.xs },
  finalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  place: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceRaised,
  },
  placeText: { fontFamily: font.bold, fontSize: 14, color: color.textDim },
  actions: { gap: space.sm, paddingTop: space.sm },
});
