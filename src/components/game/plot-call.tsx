import { router } from 'expo-router';
import { Flag, Lightbulb, Lock, Pause, Play, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { ClueChips, CluePicker } from '@/components/game/clue-picker';
import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { breakdownRows, RoundReveal } from '@/components/game/round-reveal';
import { Scoreboard } from '@/components/game/scoreboard';
import { OptionRow, RoundsRow, SetupScreen } from '@/components/game/setup-screen';
import { draftFromTeams, type TeamDraft } from '@/components/game/team-setup';
import { TurnTimer } from '@/components/game/turn-timer';
import { COMMON_MESSAGES, useEventToasts } from '@/components/game/use-event-toasts';
import { useExitGuard } from '@/components/game/use-exit-guard';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import {
  canShowMore,
  CLUE_COST,
  clueSource,
  createInitialState,
  currentPoints,
  KINDS,
  linesFor,
  movieById,
  reducer,
  restore,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type Kind,
  type PlotMovie,
  type State,
  type TurnSeconds,
} from '@/games/plot-call/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space, touch } from '@/theme/tokens';

const NAMES: Record<Kind, string> = { gist: 'The Gist', cast: 'Cast List' };
const SLUGS: Record<Kind, string> = { gist: 'the-gist', cast: 'cast-list' };

/** The Gist: a typed film synopsis. Cast List: a programme's dramatis personae. */
const paper = { bg: '#F1E9D8', ink: '#2A2117', dim: '#75664F', rule: '#D8CBB0', locked: '#C9BCA2' };

export function PlotCallGame({ kind }: { kind: Kind }) {
  const NAME = NAMES[kind];
  const [state, dispatch, hydrated] = usePersistentReducer(SLUGS[kind], reducer, () => createInitialState(kind), { version: VERSION, validate, restore });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    ...COMMON_MESSAGES,
    wrong: (e) => [`Not "${String(e.guess)}". Keep guessing!`, 'wrong'],
    'no-movies': () => ['No movies available', 'wrong'],
  });

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup name={NAME} state={state} dispatch={dispatch} />;
  if (state.phase === 'finished') {
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results teams={state.teams} rows={breakdownRows(state.history)} onNewGame={() => dispatch({ type: 'NEW_GAME' })} onExit={() => router.dismissTo('/')} />
      </Screen>
    );
  }
  if (state.phase === 'roundOver') return <RoundOver name={NAME} state={state} dispatch={dispatch} />;
  return <PlayView key={`${state.movieId}-${state.steal}`} name={NAME} state={state} dispatch={dispatch} />;
}

function Setup({ name, state, dispatch }: { name: string; state: State; dispatch: (a: Action) => void }) {
  const [draft, setDraft] = useState<TeamDraft>(() =>
    draftFromTeams(state.settings.mode, state.settings.mode === 'teams' ? state.teams.map((t) => t.name) : []),
  );
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(state.settings.turnSeconds);
  const [rounds, setRounds] = useState<number>(state.settings.rounds ?? 5);
  const k = KINDS[state.kind];
  const blurb =
    state.kind === 'gist'
      ? `Read how a Telugu movie's story begins and name the film. Stuck? Read on, a sentence at a time (−${k.lineCost} each), or ask who's starring, the year or the director (−${CLUE_COST}). Run out of time and the next team can steal for half. Plots come from Wikipedia.`
      : `Characters from a Telugu movie, one name at a time, smaller parts first. Name the film on the first name for 100. Each extra name costs ${k.lineCost}; the year, director or music costs ${CLUE_COST}. Run out of time and the next team can steal for half. Cast lists come from Wikipedia.`;
  return (
    <SetupScreen
      name={name}
      blurb={blurb}
      draft={draft}
      onDraft={setDraft}
      onStart={() => dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, turnSeconds, rounds, seed: Math.random() })}>
      <OptionRow label="Turn timer" value={turnSeconds} onChange={setTurnSeconds} options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))} />
      <RoundsRow value={rounds} onChange={setRounds} />
    </SetupScreen>
  );
}

/** The lines shown so far, and a locked bar for each one still hidden. */
function Sheet({ kind, movie, shown }: { kind: Kind; movie: PlotMovie; shown: number }) {
  const lines = linesFor(kind, movie);
  const hidden = lines.length - shown;
  const gist = kind === 'gist';
  return (
    <View style={styles.sheet}>
      <T style={styles.sheetHead}>{gist ? 'The story so far' : 'Characters'}</T>
      <View style={gist ? styles.gistBody : styles.castBody}>
        {lines.slice(0, shown).map((line, i) => (
          <Animated.View key={`${i}-${line}`} entering={i > 0 ? FadeInDown.springify() : undefined} style={!gist && styles.castRow}>
            {gist ? (
              <T style={styles.gistLine}>{line}</T>
            ) : (
              <>
                <T style={styles.castNum}>{i + 1}</T>
                <T style={styles.castName}>{line}</T>
              </>
            )}
          </Animated.View>
        ))}
        {Array.from({ length: hidden }, (_, i) => (
          <View key={`h${i}`} style={styles.lockedRow}>
            <Lock size={14} color={paper.locked} />
            <View style={[styles.lockedBar, { width: gist ? '85%' : 120 + ((i * 37) % 60) }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

function PlayView({ name, state, dispatch }: { name: string; state: State; dispatch: (a: Action) => void }) {
  const movie = movieById(state.movieId);
  const team = state.teams[state.activeTeam];
  const solo = state.settings.mode === 'solo';
  const [guess, setGuess] = useState('');
  const [cluesOpen, setCluesOpen] = useState(false);
  const k = KINDS[state.kind];

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  if (!movie) return null;
  const roundLabel = state.steal ? 'Steal chance' : roundTitle(state.round, state.settings.rounds);

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={name} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={state.steal ? 'Steal chance: everything shown so far, half time, half points' : roundLabel}
          team={team}
          solo={solo}
          hint={`A movie from the ${Math.floor(movie.year / 10) * 10}s.`}
          seconds={Math.round(state.clock.durationMs / 1000)}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  const source = clueSource(movie);
  const cluesLeft = k.clues.filter((c) => !state.clues.includes(c) && source?.[c] != null).length;
  const more = canShowMore(state);
  const submit = () => {
    if (!guess.trim()) return;
    dispatch({ type: 'GUESS', text: guess, now: Date.now() });
    setGuess('');
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen
        back
        kicker={solo ? roundLabel : `${roundLabel} · ${team.name}`}
        title={name}
        right={
          <IconButton label={paused ? 'Resume' : 'Pause'} onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
            {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
          </IconButton>
        }
        footer={
          !paused && (
            <View style={styles.guessBar}>
              <TextInput
                value={guess}
                onChangeText={setGuess}
                onSubmitEditing={submit}
                placeholder="Type the movie title"
                placeholderTextColor={color.textMuted}
                autoCorrect={false}
                autoCapitalize="words"
                returnKeyType="send"
                submitBehavior="submit"
                accessibilityLabel="Your guess"
                style={styles.input}
              />
              <Button size="lg" label="Guess" onPress={submit} disabled={!guess.trim()} />
            </View>
          )
        }>
        <View style={styles.statusRow}>
          <View style={styles.worth}>
            <T variant="label" tone="muted">
              Worth now
            </T>
            <T style={styles.worthNum}>{currentPoints(state)}</T>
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
            <Sheet kind={state.kind} movie={movie} shown={state.shown} />
            <ClueChips movie={source} shown={state.clues} />
            <View style={styles.actions}>
              <Button
                variant="secondary"
                label={more ? `${state.kind === 'gist' ? 'Tell me more' : 'Another name'} · −${k.lineCost}` : state.kind === 'gist' ? 'That’s all of it' : 'All names shown'}
                icon={<Plus size={18} color={color.text} />}
                onPress={() => dispatch({ type: 'MORE' })}
                disabled={!more}
              />
              <Button
                variant="secondary"
                label={`Clue · −${CLUE_COST}`}
                icon={<Lightbulb size={18} color={color.text} />}
                onPress={() => setCluesOpen(true)}
                disabled={cluesLeft === 0}
              />
            </View>
            <Button variant="ghost" label="Give up" icon={<Flag size={18} color={color.textDim} />} onPress={() => dispatch({ type: 'GIVE_UP' })} />
            {state.wrong.length > 0 && (
              <View style={styles.wrongList}>
                {state.wrong.map((w) => (
                  <View key={w} style={styles.wrongChip}>
                    <T variant="caption" tone="dim" style={styles.strike}>
                      {w}
                    </T>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
        <CluePicker
          open={cluesOpen}
          onClose={() => setCluesOpen(false)}
          movie={source}
          shown={state.clues}
          cost={CLUE_COST}
          keys={k.clues}
          onBuy={(clue) => dispatch({ type: 'BUY_CLUE', clue })}
        />
      </Screen>
    </KeyboardAvoider>
  );
}

function RoundOver({ name, state, dispatch }: { name: string; state: State; dispatch: (a: Action) => void }) {
  const result = state.history[state.history.length - 1];
  const movie = movieById(state.movieId);
  const facts = movie ? [movie.year, movie.lead, movie.director && `dir. ${movie.director}`].filter(Boolean).join(' · ') : '';
  return (
    <Screen back kicker={roundTitle(state.round, state.settings.rounds)} title={name}>
      {result && movie && (
        <RoundReveal result={result} teams={state.teams} solo={state.settings.mode === 'solo'} answer={result.label} detail={facts} />
      )}
      <Scoreboard teams={state.teams} />
      <Button size="hero" label={roundsDone(state.settings.rounds, state.round) ? 'See results' : 'Next round'} fill onPress={() => dispatch({ type: 'NEXT_ROUND', seed: Math.random() })} />
      <Button size="lg" variant="secondary" label="End game" fill onPress={() => dispatch({ type: 'END_GAME' })} />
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
  flex: { flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  worth: { gap: 2 },
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: color.accent },
  sheet: { gap: space.md, padding: space.xl, borderRadius: radius.md, backgroundColor: paper.bg },
  sheetHead: {
    fontFamily: font.bold,
    fontSize: 12,
    letterSpacing: 3,
    textTransform: 'uppercase',
    color: paper.dim,
    paddingBottom: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: paper.rule,
  },
  gistBody: { gap: space.md },
  gistLine: { fontFamily: font.semibold, fontSize: 18, lineHeight: 27, color: paper.ink },
  castBody: { gap: space.sm },
  castRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  castNum: { width: 20, fontFamily: font.bold, fontSize: 14, color: paper.dim, textAlign: 'right' },
  castName: { flex: 1, fontFamily: font.display, fontSize: 26, lineHeight: 32, color: paper.ink, textTransform: 'uppercase' },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 28 },
  lockedBar: { height: 10, borderRadius: 5, backgroundColor: paper.locked },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  wrongList: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  wrongChip: { paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: color.surface },
  strike: { textDecorationLine: 'line-through' },
  guessBar: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    borderTopWidth: 1,
    borderTopColor: color.line,
    backgroundColor: color.bg,
  },
  input: {
    flex: 1,
    height: touch.game,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.surface,
    paddingHorizontal: space.xl,
    color: color.text,
    fontFamily: font.semibold,
    fontSize: 17,
  },
  paused: { alignItems: 'center', gap: space.md, paddingVertical: space.xxxl, borderRadius: radius.xl, backgroundColor: color.surface },
});
