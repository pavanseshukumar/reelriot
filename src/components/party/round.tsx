import { LogOut, Pause } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { PartyPlayContext, type PartyPlay } from '@/lib/party-play';
import {
  BLOCKED_IN_PARTY,
  partyGame,
  roundActions,
  roundOver,
  roundScore,
  roundSolved,
  type PlayState,
} from '@/party/games';
import { GRACE_MS, hasReported, roundEndsAt, roundStartsAt, solvePlace, SPEED_BONUS, type Room } from '@/party/room';
import { color, font, radius, space } from '@/theme/tokens';

import { DotStack, ordinal, TimerBar, useNow } from './bits';
import { gameInfo, GAME_SCREENS } from './game-screens';
import { PausedCard, PausedOverlay } from './pause';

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
  onPause,
  onResume,
}: {
  room: Room;
  me: string;
  onReport: (points: number, answer: string | null, solved: boolean, ms: number) => void;
  onLeave: () => void;
  onPause: () => void;
  onResume: () => void;
}) {
  const game = partyGame(room.settings.game);
  const Game = GAME_SCREENS[room.settings.game];
  const startAt = roundStartsAt(room);
  const playEndsAt = roundEndsAt(room) - GRACE_MS;
  const reported = hasReported(room, me);
  const [started, setStarted] = useState(() => Date.now() >= startAt);
  const { index, seeds, settings } = room;
  const myName = room.players.find((p) => p.id === me)?.name ?? 'You';
  const paused = room.pausedAt != null;

  const [sink] = useState(() => new RoundSink());
  const report = useCallback(
    (state: unknown) => {
      if (!game || !sink.claim()) return;
      const points = state ? roundScore(state as PlayState) : 0;
      // How long this phone took; startAt moves on by any pause, so paused time doesn't count.
      const ms = Math.max(0, Date.now() - startAt);
      onReport(points, state ? game.answer(state) : null, state ? roundSolved(game, state, points) : false, ms);
    },
    [sink, game, onReport, startAt],
  );

  useEffect(() => {
    if (started || paused) return;
    const t = setTimeout(() => setStarted(true), Math.max(0, startAt - Date.now()));
    return () => clearTimeout(t);
  }, [started, startAt, paused]);

  // Out of time: send whatever this phone has, e.g. the titles cleared so far.
  useEffect(() => {
    if (reported || paused) return;
    const t = setTimeout(() => report(sink.latest()), Math.max(0, playEndsAt - Date.now()));
    return () => clearTimeout(t);
  }, [reported, playEndsAt, report, sink, paused]);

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
          const actions = roundActions(game, {
            seed: seeds[i],
            name: myName,
            seconds: settings.seconds,
            options: settings.options,
            startAt,
          });
          for (const a of i < index ? actions.slice(0, 2) : actions) s = reducer(s, a as never);
        }
        return s;
      },
      blocked: (a) => BLOCKED_IN_PARTY.has(a.type),
      onState,
      over: (s) => roundOver(s as PlayState),
      kicker: `Round ${index + 1} of ${seeds.length}`,
      leave: onLeave,
      paused,
      pause: onPause,
    };
  }, [game, index, seeds, myName, settings.seconds, settings.options, startAt, onState, onLeave, paused, onPause]);

  if (!game || !Game || !play) return null;

  const bar = { room, me, onLeave, onPause, onResume };
  if (!started) return <Countdown {...bar} startAt={startAt} />;

  if (reported) return <Waiting {...bar} />;

  return (
    <PartyPlayContext value={play}>
      <View style={styles.flex}>
        <Game />
        {paused && <PausedOverlay room={room} me={me} onResume={onResume} />}
      </View>
    </PartyPlayContext>
  );
}

type Bar = { room: Room; me: string; onLeave: () => void; onPause: () => void; onResume: () => void };

/** Pause (anyone) and leave, in a round's header. */
function RoundActions({ room, onLeave, onPause }: Bar) {
  return (
    <View style={styles.actions}>
      <IconButton label="Pause the game for everyone" onPress={onPause} disabled={room.pausedAt != null}>
        <Pause size={20} color={color.text} />
      </IconButton>
      <IconButton label="Leave the room" onPress={onLeave}>
        <LogOut size={20} color={color.textDim} />
      </IconButton>
    </View>
  );
}

/** "Get ready": the game, the round, and 3, 2, 1. */
function Countdown({ startAt, ...bar }: Bar & { startAt: number }) {
  const { room, me, onResume } = bar;
  const now = useNow(room.pausedAt == null, 200);
  const game = partyGame(room.settings.game)!;
  const info = gameInfo(game.slug);
  const Icon = info.icon;
  const left = Math.max(1, Math.ceil((startAt - now) / 1000));
  return (
    <Screen
      kicker={`Round ${room.index + 1} of ${room.seeds.length}`}
      title="Get ready"
      right={<RoundActions {...bar} />}>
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
        {room.pausedAt != null ? (
          <PausedCard room={room} me={me} onResume={onResume} />
        ) : (
          <Animated.View key={left} entering={ZoomIn.duration(260)} style={styles.count}>
            <T style={styles.countText}>{left}</T>
          </Animated.View>
        )}
      </View>
    </Screen>
  );
}

/** This phone is done: its points, its place among the solvers, the answer, and who's still playing. */
function Waiting(bar: Bar) {
  const { room, me, onResume } = bar;
  const paused = room.pausedAt != null;
  const now = useNow(!paused, 250);
  const points = room.scores[room.index]?.[me] ?? 0;
  const place = solvePlace(room, me);
  const bonus = place ? SPEED_BONUS[Math.min(place - 1, SPEED_BONUS.length - 1)] : 0;
  const answer = room.answers[room.index];
  const here = room.players.filter((p) => p.connected);
  const done = here.filter((p) => hasReported(room, p.id));
  const playing = here.filter((p) => !hasReported(room, p.id));
  return (
    <Screen
      kicker={`Round ${room.index + 1} of ${room.seeds.length}`}
      title="Round done"
      right={<RoundActions {...bar} />}>
      <Animated.View entering={ZoomIn.duration(300)} style={styles.scoreCard}>
        <T variant="label" tone="muted">
          You scored
        </T>
        <T style={[styles.points, !points && { color: color.textDim }]}>{points ? `+${points}` : '0'}</T>
        {place != null && (
          <T variant="bodyStrong" tone="accent" style={styles.centerText}>
            {ordinal(place)} to crack it so far · +{bonus} speed bonus
          </T>
        )}
        {answer && (
          <T variant="body" tone="dim" style={styles.centerText}>
            It was <T variant="bodyStrong">{answer}</T>
          </T>
        )}
      </Animated.View>

      {paused && <PausedCard room={room} me={me} onResume={onResume} />}

      <Animated.View entering={FadeIn.delay(200)} style={styles.waitBlock}>
        <View style={styles.waitRow}>
          <T variant="bodyStrong" style={styles.flex}>
            {playing.length ? `Waiting for ${playing.length} more…` : 'Everyone is done'}
          </T>
          <DotStack people={done} />
        </View>
        {playing.length > 0 && !paused && (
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
  actions: { flexDirection: 'row', gap: space.xs },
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
