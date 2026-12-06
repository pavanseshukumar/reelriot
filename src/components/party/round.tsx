import { LogOut } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { PartyPlayContext, type PartyPlay } from '@/lib/party-play';
import { BLOCKED_IN_PARTY, partyGame, roundActions, roundOver, roundScore, type PlayState } from '@/party/games';
import { GRACE_MS, hasReported, roundEndsAt, roundStartsAt, type Room } from '@/party/room';
import { color, font, radius, space } from '@/theme/tokens';

import { DotStack, TimerBar, useNow } from './bits';
import { gameInfo, GAME_SCREENS } from './game-screens';

/** This round's latest game state, and whether its score has gone to the room (once only). */
class RoundSink {
  private state: unknown = null;
  private sent = false;
  keep(state: unknown) {
    this.state = state;
  }
  latest() {
    return this.state;
  }
  claim() {
    if (this.sent) return false;
    this.sent = true;
    return true;
  }
}

/**
 * One round on this phone: a short countdown, then the game's own screen with this round's
 * puzzle, then a wait for the others. Remount it per round.
 */
export function PartyRound({
  room,
  me,
  onReport,
  onLeave,
}: {
  room: Room;
  me: string;
  onReport: (points: number, answer: string | null) => void;
  onLeave: () => void;
}) {
  const game = partyGame(room.settings.game);
  const Game = GAME_SCREENS[room.settings.game];
  const startAt = roundStartsAt(room);
  const playEndsAt = roundEndsAt(room) - GRACE_MS;
  const reported = hasReported(room, me);
  const [started, setStarted] = useState(() => Date.now() >= startAt);
  const { index, seeds, settings } = room;
  const myName = room.players.find((p) => p.id === me)?.name ?? 'You';

  const [sink] = useState(() => new RoundSink());
  const report = useCallback(
    (state: unknown) => {
      if (!game || !sink.claim()) return;
      onReport(state ? roundScore(state as PlayState) : 0, state ? game.answer(state) : null);
    },
    [sink, game, onReport],
  );

  useEffect(() => {
    if (started) return;
    const t = setTimeout(() => setStarted(true), Math.max(0, startAt - Date.now()));
    return () => clearTimeout(t);
  }, [started, startAt]);

  // Out of time: send whatever this phone has, e.g. the titles cleared so far.
  useEffect(() => {
    if (reported) return;
    const t = setTimeout(() => report(sink.latest()), Math.max(0, playEndsAt - Date.now()));
    return () => clearTimeout(t);
  }, [reported, playEndsAt, report, sink]);

  const onState = useCallback(
    (s: unknown) => {
      sink.keep(s);
      if (roundOver(s as PlayState)) report(s);
    },
    [sink, report],
  );

  const play = useMemo<PartyPlay | null>(() => {
    if (!game) return null;
    return {
      init: (reducer, create) => {
        // Replay the earlier rounds' deals first, so every phone skips the same used puzzles.
        let s = create();
        for (let i = 0; i <= index; i++) {
          const actions = roundActions(game, { seed: seeds[i], name: myName, seconds: settings.seconds, startAt });
          for (const a of i < index ? actions.slice(0, 2) : actions) s = reducer(s, a as never);
        }
        return s;
      },
      blocked: (a) => BLOCKED_IN_PARTY.has(a.type),
      onState,
      over: (s) => roundOver(s as PlayState),
      kicker: `Round ${index + 1} of ${seeds.length}`,
      leave: onLeave,
    };
  }, [game, index, seeds, myName, settings.seconds, startAt, onState, onLeave]);

  if (!game || !Game || !play) return null;

  if (!started) return <Countdown room={room} startAt={startAt} onLeave={onLeave} />;

  if (reported) return <Waiting room={room} me={me} onLeave={onLeave} />;

  return (
    <PartyPlayContext value={play}>
      <Game />
    </PartyPlayContext>
  );
}

function LeaveButton({ onLeave }: { onLeave: () => void }) {
  return (
    <IconButton label="Leave the room" onPress={onLeave}>
      <LogOut size={20} color={color.textDim} />
    </IconButton>
  );
}

/** "Get ready": the game, the round, and 3, 2, 1. */
function Countdown({ room, startAt, onLeave }: { room: Room; startAt: number; onLeave: () => void }) {
  const now = useNow(true, 200);
  const game = partyGame(room.settings.game)!;
  const info = gameInfo(game.slug);
  const Icon = info.icon;
  const left = Math.max(1, Math.ceil((startAt - now) / 1000));
  return (
    <Screen
      kicker={`Round ${room.index + 1} of ${room.seeds.length}`}
      title="Get ready"
      right={<LeaveButton onLeave={onLeave} />}>
      <View style={styles.center}>
        <View style={styles.gameIcon}>
          <Icon size={34} color={color.accent} />
        </View>
        <T variant="hero" style={styles.centerText}>
          {info.name}
        </T>
        <T variant="body" tone="dim" style={styles.centerText}>
          {game.how}
        </T>
        <Animated.View key={left} entering={ZoomIn.duration(260)} style={styles.count}>
          <T style={styles.countText}>{left}</T>
        </Animated.View>
      </View>
    </Screen>
  );
}

/** This phone is done: its points, the answer, and who's still playing. */
function Waiting({ room, me, onLeave }: { room: Room; me: string; onLeave: () => void }) {
  const now = useNow(true, 250);
  const points = room.scores[room.index]?.[me] ?? 0;
  const answer = room.answers[room.index];
  const here = room.players.filter((p) => p.connected);
  const done = here.filter((p) => hasReported(room, p.id));
  const playing = here.filter((p) => !hasReported(room, p.id));
  return (
    <Screen
      kicker={`Round ${room.index + 1} of ${room.seeds.length}`}
      title="Round done"
      right={<LeaveButton onLeave={onLeave} />}>
      <Animated.View entering={ZoomIn.duration(300)} style={styles.scoreCard}>
        <T variant="label" tone="muted">
          You scored
        </T>
        <T style={[styles.points, !points && { color: color.textDim }]}>{points ? `+${points}` : '0'}</T>
        {answer && (
          <T variant="body" tone="dim" style={styles.centerText}>
            It was <T variant="bodyStrong">{answer}</T>
          </T>
        )}
      </Animated.View>

      <Animated.View entering={FadeIn.delay(200)} style={styles.waitBlock}>
        <View style={styles.waitRow}>
          <T variant="bodyStrong" style={styles.flex}>
            {playing.length ? `Waiting for ${playing.length} more…` : 'Everyone is done'}
          </T>
          <DotStack people={done} />
        </View>
        {playing.length > 0 && (
          <>
            <T variant="caption" tone="muted">
              Still playing: {playing.map((p) => p.name).join(', ')}
            </T>
            <TimerBar startedAt={roundStartsAt(room)} endsAt={roundEndsAt(room)} now={now} />
          </>
        )}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', gap: space.md, paddingTop: space.xl },
  centerText: { textAlign: 'center' },
  gameIcon: {
    width: 76,
    height: 76,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${color.accent}1F`,
  },
  count: {
    marginTop: space.xl,
    width: 132,
    height: 132,
    borderRadius: 66,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: color.accent,
  },
  countText: { fontFamily: font.display, fontSize: 72, lineHeight: 84, color: color.accent },
  scoreCard: {
    alignItems: 'center',
    gap: space.sm,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  points: { fontFamily: font.display, fontSize: 64, lineHeight: 74, color: color.accent },
  waitBlock: { gap: space.md },
  waitRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
