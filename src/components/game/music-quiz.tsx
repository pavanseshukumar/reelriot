import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Check, Flag, Mic, Pause, Play, SlidersVertical, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { Scoreboard } from '@/components/game/scoreboard';
import { OptionRow, RoundsRow, SetupScreen } from '@/components/game/setup-screen';
import { draftFromTeams, type TeamDraft } from '@/components/game/team-setup';
import { TeamBadge } from '@/components/game/team-badge';
import { TurnTimer } from '@/components/game/turn-timer';
import { useClip } from '@/components/game/use-clip';
import { useEventToasts } from '@/components/game/use-event-toasts';
import { useExitGuard } from '@/components/game/use-exit-guard';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import {
  activeTeamIndex,
  createInitialState,
  currentWorth,
  MAX_FAILED,
  reducer,
  restore,
  ROUND_OPTIONS,
  roundOf,
  songById,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type Kind,
  type Rounds,
  type State,
  type TurnSeconds,
} from '@/games/music-quiz/engine';
import { usePartyPlay } from '@/lib/party-play';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

/** Each quiz has its own look: a studio mixing desk, or a microphone under a spotlight. */
const LOOK = {
  director: {
    name: 'Music Director',
    question: 'Who composed this?',
    blurb:
      'Just listen: no song name, no movie. Pick the music director from four. Answer quickly: it is worth 100 at the start, sliding to 50. One pick only, and every team gets its own song each round. Clips stream from iTunes, so this needs internet.',
    accent: '#2DD4BF',
    panel: '#0B1F1E',
    line: '#164B47',
    Icon: SlidersVertical,
  },
  singer: {
    name: 'Name the Singer',
    question: 'Whose voice is this?',
    blurb:
      'Hear the voice, pick the playback singer from four. Answer quickly: it is worth 100 at the start, sliding to 50. One pick only, and every team gets its own song each round. Clips stream from iTunes, so this needs internet.',
    accent: '#E879F9',
    panel: '#1E0D24',
    line: '#4A1F57',
    Icon: Mic,
  },
} as const;

export function MusicQuizGame({ kind }: { kind: Kind }) {
  const look = LOOK[kind];
  const [state, dispatch, hydrated] = usePersistentReducer(
    kind === 'director' ? 'music-director' : 'name-the-singer',
    reducer,
    () => createInitialState(kind),
    { version: VERSION, validate, restore },
  );
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    right: (e) => [`Correct! +${String(e.points)}`, 'right'],
    'wrong-pick': (e) => [`No, it was ${String(e.answer)}`, 'wrong'],
    timeout: (e) => [`Time's up! It was ${String(e.answer)}`, 'wrong'],
    'song-failed': () => ["That clip didn't load. Here's another song"],
    'no-songs': () => ['No songs available', 'wrong'],
  });

  if (!hydrated) return <Screen back title={look.name}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} kind={kind} />;
  if (state.phase === 'finished') {
    const rows = state.history.map((r, i) => ({
      key: `${i}`,
      label: `${r.round}. ${songById(r.songId)?.title ?? ''}`,
      detail: r.correct ? r.answer : r.picked ? `Picked ${r.picked} · was ${r.answer}` : `Time's up · was ${r.answer}`,
      teamId: r.teamId,
      points: r.points,
    }));
    return (
      <Screen back kicker="Final results" title={look.name} accent={look.accent}>
        <Results teams={state.teams} rows={rows} onNewGame={() => dispatch({ type: 'NEW_GAME' })} onExit={() => router.dismissTo('/')} />
      </Screen>
    );
  }
  if (state.phase === 'roundOver') return <Reveal state={state} dispatch={dispatch} kind={kind} />;
  // Remount per song so the player is fresh.
  return <PlayView key={`${state.turn}-${state.songId}`} state={state} dispatch={dispatch} kind={kind} />;
}

function Setup({ state, dispatch, kind }: { state: State; dispatch: (a: Action) => void; kind: Kind }) {
  const [draft, setDraft] = useState<TeamDraft>(() =>
    draftFromTeams(state.settings.mode, state.settings.mode === 'teams' ? state.teams.map((t) => t.name) : []),
  );
  const [rounds, setRounds] = useState<Rounds>(state.settings.rounds ?? 3);
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(state.settings.turnSeconds);
  return (
    <SetupScreen
      name={LOOK[kind].name}
      blurb={LOOK[kind].blurb}
      draft={draft}
      onDraft={setDraft}
      onStart={() =>
        dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, rounds, turnSeconds, seed: Math.random() })
      }>
      <RoundsRow
        label={draft.mode === 'solo' ? 'Songs' : 'Songs per team'}
        value={rounds}
        onChange={setRounds}
        presets={ROUND_OPTIONS}
        hint="Every team gets one song a round."
      />
      <OptionRow
        label="Answer timer"
        value={turnSeconds}
        onChange={setTurnSeconds}
        options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))}
      />
    </SetupScreen>
  );
}

/** Level meters that move with the clip: deterministic from the playback position. */
function Meters({ time, playing, accent }: { time: number; playing: boolean; accent: string }) {
  const bars = 16;
  const t = Math.floor(time * 4);
  return (
    <View style={styles.meters} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: bars }, (_, i) => {
        const level = playing ? 0.2 + 0.8 * Math.abs(Math.sin((t + 1) * (i + 3) * 0.37)) : 0.12;
        return <View key={i} style={[styles.meter, { height: `${Math.round(level * 100)}%`, backgroundColor: accent, opacity: 0.35 + level * 0.65 }]} />;
      })}
    </View>
  );
}

function PlayView({ state, dispatch, kind }: { state: State; dispatch: (a: Action) => void; kind: Kind }) {
  const look = LOOK[kind];
  const song = songById(state.songId);
  const team = state.teams[activeTeamIndex(state)];
  const solo = state.settings.mode === 'solo';
  const round = roundOf(state);
  const [loadFailed, setLoadFailed] = useState(false);
  const autoSwap = state.failedIds.length < MAX_FAILED;
  // In a party the clock is already running when the round opens, so the clip plays itself.
  const inParty = usePartyPlay() != null;

  const clip = useClip(
    song?.preview ?? null,
    state.clock,
    () => {
      if (state.clock.status === 'ready' && autoSwap) dispatch({ type: 'SWAP_SONG', seed: Math.random(), failed: true });
      else setLoadFailed(true);
    },
    inParty,
  );
  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  if (!song) return null;
  const kicker = `${roundTitle(round, state.settings.rounds)}${solo ? '' : ` · ${team.name}`}`;

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={look.name} accent={look.accent} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={roundTitle(round, state.settings.rounds)}
          team={team}
          solo={solo}
          accent={look.accent}
          hint={
            loadFailed
              ? "Clips aren't loading. Check your internet connection."
              : clip.ready
                ? `${look.question} The clock starts when you press play.`
                : 'Loading the clip…'
          }
          seconds={state.settings.turnSeconds}
          startLabel="Play"
          disabled={!clip.ready}
          onStart={() => {
            dispatch({ type: 'START_TURN', now: Date.now() });
            clip.play();
          }}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  return (
    <Screen
      back
      kicker={kicker}
      title={look.name}
      accent={look.accent}
      right={
        <IconButton label={paused ? 'Resume' : 'Pause'} onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
          {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
        </IconButton>
      }>
      <View style={styles.statusRow}>
        <View>
          <T variant="label" tone="muted">
            Worth now
          </T>
          <T style={[styles.worthNum, { color: look.accent }]}>{currentWorth(state, now)}</T>
        </View>
        <TurnTimer clock={state.clock} now={now} />
      </View>

      {paused ? (
        <Animated.View entering={FadeIn} style={styles.paused}>
          <T variant="display">Paused</T>
          <Button size="lg" label="Resume" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
        </Animated.View>
      ) : (
        <>
          <View style={[styles.stage, { backgroundColor: look.panel, borderColor: look.line }]}>
            <View style={styles.stageHead}>
              <look.Icon size={22} color={look.accent} />
              <T variant="title">{look.question}</T>
            </View>
            <Meters time={clip.status.currentTime} playing={clip.status.playing} accent={look.accent} />
            <Button
              variant="secondary"
              label={clip.status.playing ? 'Pause clip' : 'Play clip'}
              icon={clip.status.playing ? <Pause size={18} color={color.text} /> : <Play size={18} color={color.text} />}
              onPress={clip.toggle}
            />
          </View>
          <View style={styles.options}>
            {state.options.map((o) => (
              <Pressable
                key={o}
                accessibilityRole="button"
                accessibilityLabel={`Pick ${o}`}
                onPress={() => dispatch({ type: 'PICK', option: o, now: Date.now() })}
                style={({ pressed }) => [styles.option, { borderColor: look.line }, pressed && { backgroundColor: look.panel, borderColor: look.accent }]}>
                <T variant="bodyStrong" style={styles.center}>
                  {o}
                </T>
              </Pressable>
            ))}
          </View>
          <T variant="caption" tone="muted" style={styles.center}>
            One pick only. A wrong pick or running out of time scores 0.
          </T>
        </>
      )}
    </Screen>
  );
}

function Reveal({ state, dispatch, kind }: { state: State; dispatch: (a: Action) => void; kind: Kind }) {
  const look = LOOK[kind];
  const r = state.result;
  const song = songById(state.songId);
  const team = state.teams.find((t) => t.id === r?.teamId);
  const solo = state.settings.mode === 'solo';
  const last = roundsDone(state.settings.rounds, (state.turn + 1) / state.teams.length);
  const nextTeam = state.teams[(state.turn + 1) % state.teams.length];
  if (!r || !song) return null;
  const credit = kind === 'director' ? `Sung by ${song.artist}` : `Music by ${song.composer}`;
  return (
    <Screen back kicker={roundTitle(r.round, state.settings.rounds)} title={look.name} accent={look.accent}>
      <Animated.View entering={ZoomIn.springify()} style={[styles.reveal, { borderColor: look.line }]}>
        <View style={styles.verdict}>
          {r.correct ? <Check size={22} color="#86EFAC" /> : <X size={22} color="#FCA5A5" />}
          <T variant="label" style={{ color: r.correct ? '#86EFAC' : '#FCA5A5' }}>
            {r.correct ? (solo ? 'Correct' : `${team?.name} got it`) : r.picked ? `Not ${r.picked}` : "Time's up"}
          </T>
        </View>
        <T variant="hero" style={styles.center}>
          {r.answer}
        </T>
        {song.artwork && (
          <Image source={song.artwork} style={styles.artwork} contentFit="cover" transition={200} accessibilityLabel={`${song.movie} soundtrack artwork`} />
        )}
        <T variant="title" style={styles.center}>
          {song.title}
        </T>
        <T variant="body" tone="dim" style={styles.center}>
          {song.movie} · {song.year} · {credit}
        </T>
        {r.correct && (
          <View style={styles.points}>
            {team && !solo && <TeamBadge team={team} />}
            <T style={[styles.worthNum, { color: look.accent }]}>+{r.points}</T>
          </View>
        )}
      </Animated.View>
      <Scoreboard teams={state.teams} />
      <Button
        size="hero"
        fill
        label={last ? 'See results' : solo ? 'Next song' : `Next: ${nextTeam.name}`}
        onPress={() => dispatch({ type: 'NEXT', seed: Math.random() })}
      />
      <T variant="caption" tone="muted" style={styles.center}>
        Clip and artwork from iTunes
      </T>
    </Screen>
  );
}

function EndButton({ dispatch }: { dispatch: (a: Action) => void }) {
  return (
    <IconButton label="End game" onPress={() => dispatch({ type: 'END_GAME' })}>
      <Flag size={20} color={color.text} />
    </IconButton>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50 },
  stage: { alignItems: 'center', gap: space.lg, padding: space.xl, borderRadius: radius.xl, borderWidth: 1 },
  stageHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meters: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 84, alignSelf: 'stretch', justifyContent: 'center' },
  meter: { width: 10, borderRadius: 3 },
  options: { gap: space.sm },
  option: {
    minHeight: 60,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    backgroundColor: color.surface,
  },
  reveal: {
    alignItems: 'center',
    gap: space.md,
    padding: space.xxl,
    borderRadius: radius.xl,
    borderWidth: 1,
    backgroundColor: color.surfaceRaised,
  },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  artwork: { width: 150, height: 150, borderRadius: radius.md },
  points: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  paused: { alignItems: 'center', gap: space.md, paddingVertical: space.xxxl, borderRadius: radius.xl, backgroundColor: color.surface },
});
