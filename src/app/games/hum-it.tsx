import { router } from 'expo-router';
import { AudioLines, Check, Eye, Flag, Pause, Play, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { Scoreboard } from '@/components/game/scoreboard';
import { OptionRow, RoundsRow, SetupScreen } from '@/components/game/setup-screen';
import { TeamBadge } from '@/components/game/team-badge';
import { draftFromTeams, type TeamDraft } from '@/components/game/team-setup';
import { TurnTimer } from '@/components/game/turn-timer';
import { useEventToasts } from '@/components/game/use-event-toasts';
import { useExitGuard } from '@/components/game/use-exit-guard';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import {
  activeTeamIndex,
  createInitialState,
  MOVIE_POINTS,
  reducer,
  restore,
  ROUND_OPTIONS,
  roundOf,
  SONG_POINTS,
  songById,
  STEAL_POINTS,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type Rounds,
  type State,
  type TurnSeconds,
  type Verdict,
} from '@/games/hum-it/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Hum It';
/** A secret cue card the hummer holds close. */
const card = { bg: '#2B1D3A', edge: '#4A3366', glow: '#C9B8FF' };

const VERDICT_LABEL: Record<Verdict, string> = { song: 'Named the song', movie: 'Movie only', steal: 'Stolen', miss: 'Missed' };

export default function HumItScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('hum-it', reducer, createInitialState, { version: VERSION, validate, restore });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    right: (e) => [`+${String(e.points)} to ${String(e.teamName)}`, 'right'],
    stolen: (e) => [`Stolen! +${String(e.points)} to ${String(e.teamName)}`, 'right'],
    missed: () => ['No points this time', 'wrong'],
    'time-up-judge': () => ["Time's up! Did anyone get it?", 'wrong'],
    'songs-recycled': () => ['All songs played. Reshuffling the list'],
    'no-songs': () => ['No songs available', 'wrong'],
  });

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} />;
  if (state.phase === 'finished') {
    const rows = state.history.map((r, i) => {
      const song = songById(r.songId);
      return {
        key: `${i}`,
        label: `${r.round}. ${song?.title ?? ''}`,
        detail: `${song?.movie ?? ''} · ${VERDICT_LABEL[r.verdict]}`,
        teamId: r.scorerId ?? r.teamId,
        points: r.points,
      };
    });
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results teams={state.teams} rows={rows} onNewGame={() => dispatch({ type: 'NEW_GAME' })} onExit={() => router.dismissTo('/')} />
      </Screen>
    );
  }
  return <PlayView key={`${state.turn}`} state={state} dispatch={dispatch} />;
}

function Setup({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const [draft, setDraft] = useState<TeamDraft>(() =>
    draftFromTeams(state.settings.mode, state.settings.mode === 'teams' ? state.teams.map((t) => t.name) : []),
  );
  const [rounds, setRounds] = useState<Rounds>(state.settings.rounds ?? 3);
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(state.settings.turnSeconds);
  return (
    <SetupScreen
      name={NAME}
      blurb={`One player secretly sees a Telugu film song and hums it: no words, no lyrics. Their team shouts guesses. Name the song for ${SONG_POINTS}, or just the movie for ${MOVIE_POINTS}. If they miss, another team that shouts it first steals ${STEAL_POINTS}. The hummer judges.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() => dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, rounds, turnSeconds, seed: Math.random() })}>
      <RoundsRow
        label={draft.mode === 'solo' ? 'Songs' : 'Songs per team'}
        value={rounds}
        onChange={setRounds}
        presets={ROUND_OPTIONS}
        hint="Every team hums once a round."
      />
      <OptionRow label="Turn timer" value={turnSeconds} onChange={setTurnSeconds} options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))} />
    </SetupScreen>
  );
}

/** The secret song, for the hummer's eyes only. */
function SongCard({ songId }: { songId: string | null }) {
  const song = songById(songId);
  if (!song) return null;
  return (
    <Animated.View entering={ZoomIn.springify()} style={styles.card}>
      <View style={styles.cardHead}>
        <AudioLines size={18} color={card.glow} />
        <T variant="label" style={{ color: card.glow }}>
          Hum this · no words
        </T>
      </View>
      <T style={styles.songTitle}>{song.title}</T>
      <T variant="bodyStrong" tone="dim" style={styles.center}>
        {song.movie} · {song.year}
      </T>
      {!!song.composer && (
        <T variant="caption" tone="muted" style={styles.center}>
          Music by {song.composer}
        </T>
      )}
    </Animated.View>
  );
}

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const team = state.teams[activeTeamIndex(state)];
  const solo = state.settings.mode === 'solo';
  const heading = roundTitle(roundOf(state), state.settings.rounds);
  // Missed: ask whether another team stole it.
  const [missed, setMissed] = useState(false);

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  const judge = (verdict: Verdict, stealTeamId?: string) => dispatch({ type: 'JUDGE', verdict, stealTeamId, seed: Math.random(), now: Date.now() });

  if (state.clock.status === 'ready' && !state.peeked) {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={NAME} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={heading}
          team={team}
          solo={solo}
          hint={solo ? 'Look at the song, then hum it for your friends.' : `Pick a hummer from ${team.name}. Only the hummer looks!`}
          seconds={state.settings.turnSeconds}
          startLabel="Show the hummer"
          onStart={() => dispatch({ type: 'PEEK' })}
        />
      </Screen>
    );
  }

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? heading : `${heading} · ${team.name}`} title={NAME} right={<EndButton dispatch={dispatch} />}>
        <SongCard songId={state.songId} />
        <T variant="body" tone="dim" style={styles.center}>
          Hide the screen, then start the clock and hum.
        </T>
        <Button
          size="hero"
          fill
          label="Start humming"
          icon={<Play size={22} color={color.accentInk} fill={color.accentInk} />}
          onPress={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused' && !state.judging;
  const others = state.teams.filter((t) => t.id !== team.id);
  const askSteal = (missed || state.judging) && !solo && others.length > 0;

  return (
    <Screen
      back
      kicker={solo ? heading : `${heading} · ${team.name}`}
      title={NAME}
      right={
        !state.judging && (
          <IconButton label={paused ? 'Resume' : 'Pause'} onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
            {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
          </IconButton>
        )
      }>
      {!state.judging && (
        <View style={styles.timerRow}>
          <TurnTimer clock={state.clock} now={now} />
        </View>
      )}
      {paused ? (
        <Animated.View entering={FadeIn} style={styles.paused}>
          <T variant="display">Paused</T>
          <Button size="lg" label="Resume" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
        </Animated.View>
      ) : (
        <>
          <SongCard songId={state.songId} />
          {!missed && (
            <View style={styles.judge}>
              <T variant="bodyStrong" style={styles.center}>
                {state.judging ? 'Did they get it before the buzzer?' : solo ? 'Got it?' : `Did ${team.name} get it?`}
              </T>
              <Button size="hero" fill label={`Named the song · +${SONG_POINTS}`} icon={<Check size={22} color={color.accentInk} />} onPress={() => judge('song')} />
              <Button size="lg" fill variant="secondary" label={`Only the movie · +${MOVIE_POINTS}`} icon={<Eye size={20} color={color.text} />} onPress={() => judge('movie')} />
              {!state.judging && (
                <Button
                  size="lg"
                  fill
                  variant="ghost"
                  label="They missed"
                  icon={<X size={20} color={color.textDim} />}
                  onPress={() => (solo ? judge('miss') : setMissed(true))}
                />
              )}
            </View>
          )}
          {askSteal && (
            <Animated.View entering={FadeIn} style={styles.judge}>
              <T variant="bodyStrong" style={styles.center}>
                Did another team shout it first? +{STEAL_POINTS}
              </T>
              <View style={styles.stealList}>
                {others.map((t) => (
                  <Button
                    key={t.id}
                    size="lg"
                    variant="secondary"
                    label={t.name}
                    icon={<TeamBadge team={t} size={26} />}
                    onPress={() => judge('steal', t.id)}
                  />
                ))}
              </View>
            </Animated.View>
          )}
          {(missed || state.judging) && (
            <Button size="lg" fill variant={missed ? 'primary' : 'ghost'} label="Nobody got it" onPress={() => judge('miss')} />
          )}
        </>
      )}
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
  timerRow: { alignItems: 'flex-end' },
  card: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xxxl,
    paddingHorizontal: space.xl,
    borderRadius: radius.xl,
    backgroundColor: card.bg,
    borderWidth: 1.5,
    borderColor: card.edge,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  songTitle: { fontFamily: font.display, fontSize: 38, lineHeight: 46, color: color.text, textAlign: 'center', textTransform: 'uppercase' },
  judge: { gap: space.sm },
  stealList: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  paused: { alignItems: 'center', gap: space.md, paddingVertical: space.xxxl, borderRadius: radius.xl, backgroundColor: color.surface },
});
