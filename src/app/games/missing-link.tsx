import { router } from 'expo-router';
import { Flag, HelpCircle, Lightbulb, Pause, Play } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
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
  createInitialState,
  currentPoints,
  filmById,
  HINT_COST,
  HINTS,
  initials,
  personName,
  reducer,
  restore,
  ROLE_LABEL,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type Puzzle,
  type State,
  type TurnSeconds,
} from '@/games/missing-link/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Missing Link';
/** Missing Link's own look: an evidence board, cards joined by red thread. */
const board = { card: '#F1E9D8', ink: '#2A2117', dim: '#75664F', thread: '#D64545', pin: '#E85D5D' };

const guessAction = (text: string): Action => ({ type: 'GUESS', text, now: Date.now() });

export default function MissingLinkScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('missing-link', reducer, createInitialState, { version: VERSION, validate, restore });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    ...COMMON_MESSAGES,
    wrong: (e) => [`Not ${String(e.guess)}. Keep guessing!`, 'wrong'],
    'no-puzzles': () => ['No puzzles available', 'wrong'],
  });

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} />;
  if (state.phase === 'finished') {
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results teams={state.teams} rows={breakdownRows(state.history)} onNewGame={() => dispatch({ type: 'NEW_GAME' })} onExit={() => router.dismissTo('/')} />
      </Screen>
    );
  }
  if (state.phase === 'roundOver') return <RoundOver state={state} dispatch={dispatch} />;
  return <PlayView key={`${state.puzzle?.linkId}-${state.steal}`} state={state} dispatch={dispatch} />;
}

function Setup({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const [draft, setDraft] = useState<TeamDraft>(() =>
    draftFromTeams(state.settings.mode, state.settings.mode === 'teams' ? state.teams.map((t) => t.name) : []),
  );
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(state.settings.turnSeconds);
  const [rounds, setRounds] = useState<number>(state.settings.rounds ?? 5);
  return (
    <SetupScreen
      name={NAME}
      blurb={`Three Telugu movies with one person in common: an actor, a director or a music director. Name them for 100. Stuck? Find out what kind of link it is, then get their initials (−${HINT_COST} each). Run out of time and the next team can steal for half.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() => dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, turnSeconds, rounds, seed: Math.random() })}>
      <OptionRow label="Turn timer" value={turnSeconds} onChange={setTurnSeconds} options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))} />
      <RoundsRow value={rounds} onChange={setRounds} />
    </SetupScreen>
  );
}

/** Three film cards on a red thread, ending in the link: a "?" until it's solved. */
function Board({ puzzle, answer }: { puzzle: Puzzle; answer?: string }) {
  return (
    <View style={styles.board}>
      <View style={styles.thread} />
      {puzzle.films.map((id, i) => {
        const film = filmById(id);
        return (
          <Animated.View key={id} entering={FadeInDown.delay(i * 90).springify()} style={styles.filmRow}>
            <View style={styles.pin} />
            <View style={[styles.filmCard, { transform: [{ rotate: `${[-1.2, 0.8, -0.6][i]}deg` }] }]}>
              <T style={styles.filmTitle}>{film?.title}</T>
              <T style={styles.filmYear}>{film?.year}</T>
            </View>
          </Animated.View>
        );
      })}
      <View style={styles.filmRow}>
        <View style={[styles.pin, styles.pinBig]} />
        {answer ? (
          <Animated.View entering={ZoomIn.springify()} style={styles.linkSolved}>
            <T style={styles.linkName}>{answer}</T>
          </Animated.View>
        ) : (
          <View style={styles.linkUnknown} accessibilityLabel="The missing link">
            <HelpCircle size={22} color={board.pin} />
            <T variant="bodyStrong" tone="dim">
              Who links them?
            </T>
          </View>
        )}
      </View>
    </View>
  );
}

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const puzzle = state.puzzle;
  const team = state.teams[state.activeTeam];
  const solo = state.settings.mode === 'solo';
  const [guess, setGuess] = useState('');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  if (!puzzle) return null;
  const roundLabel = state.steal ? 'Steal chance' : roundTitle(state.round, state.settings.rounds);

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={NAME} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={state.steal ? 'Steal chance: same movies, half time, half points' : roundLabel}
          team={team}
          solo={solo}
          hint="Three movies, one person in common."
          seconds={Math.round(state.clock.durationMs / 1000)}
          onStart={() => {
            dispatch({ type: 'START_TURN', now: Date.now() });
          }}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  const nextHint = HINTS[state.hints.length];
  const name = personName(puzzle.person);
  const submit = () => {
    if (!guess.trim()) return;
    dispatch(guessAction(guess));
    setGuess('');
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen
        back
        kicker={solo ? roundLabel : `${roundLabel} · ${team.name}`}
        title={NAME}
        right={
          <IconButton label={paused ? 'Resume' : 'Pause'} onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
            {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
          </IconButton>
        }
        footer={
          !paused && (
            <View style={styles.guessBar}>
              <TextInput
                ref={inputRef}
                value={guess}
                onChangeText={setGuess}
                onSubmitEditing={submit}
                placeholder="Type a name"
                placeholderTextColor={color.textMuted}
                autoCorrect={false}
                autoCapitalize="words"
                returnKeyType="send"
                submitBehavior="submit"
                accessibilityLabel="Who links the three movies?"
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
            <Board puzzle={puzzle} />
            {state.hints.length > 0 && (
              <View style={styles.hints}>
                {state.hints.includes('role') && (
                  <View style={styles.hintChip}>
                    <T variant="label" tone="muted">
                      The link is
                    </T>
                    <T variant="bodyStrong">{ROLE_LABEL[puzzle.role]}</T>
                  </View>
                )}
                {state.hints.includes('initials') && (
                  <View style={styles.hintChip}>
                    <T variant="label" tone="muted">
                      Initials
                    </T>
                    <T variant="bodyStrong">{initials(name)}</T>
                  </View>
                )}
              </View>
            )}
            <View style={styles.actions}>
              {nextHint && (
                <Button
                  variant="secondary"
                  label={`${nextHint === 'role' ? 'Actor, director or music?' : 'Show initials'} · −${HINT_COST}`}
                  icon={<Lightbulb size={18} color={color.text} />}
                  onPress={() => dispatch({ type: 'HINT', hint: nextHint })}
                />
              )}
              <Button variant="ghost" label="Give up" icon={<Flag size={18} color={color.textDim} />} onPress={() => dispatch({ type: 'GIVE_UP' })} />
            </View>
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
      </Screen>
    </KeyboardAvoider>
  );
}

function RoundOver({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const result = state.history[state.history.length - 1];
  const puzzle = state.puzzle;
  const planned = puzzle ? personName(puzzle.person) : '';
  const named = state.answeredBy ? personName(state.answeredBy) : planned;
  const detail = puzzle ? (named === planned ? `The link: ${ROLE_LABEL[puzzle.role]}` : `Also right: ${planned} links them too`) : '';
  return (
    <Screen back kicker={roundTitle(state.round, state.settings.rounds)} title={NAME}>
      {result && puzzle && (
        <RoundReveal result={result} teams={state.teams} solo={state.settings.mode === 'solo'} answer="" detail={detail}>
          <Board puzzle={puzzle} answer={named} />
        </RoundReveal>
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

const PIN = 14;
const styles = StyleSheet.create({
  flex: { flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  worth: { gap: 2 },
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: color.accent },
  board: { alignSelf: 'stretch', gap: space.md, paddingLeft: space.xs },
  thread: { position: 'absolute', left: space.xs + PIN / 2 - 1, top: 28, bottom: 28, width: 2, backgroundColor: board.thread },
  filmRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pin: { width: PIN, height: PIN, borderRadius: PIN / 2, backgroundColor: board.pin, borderWidth: 2, borderColor: '#7A1F1F' },
  pinBig: { width: PIN + 4, height: PIN + 4, borderRadius: (PIN + 4) / 2, marginLeft: -2 },
  filmCard: {
    flex: 1,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.sm,
    backgroundColor: board.card,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
  },
  filmTitle: { flex: 1, fontFamily: font.display, fontSize: 24, lineHeight: 30, color: board.ink, textTransform: 'uppercase' },
  filmYear: { fontFamily: font.bold, fontSize: 15, color: board.dim },
  linkUnknown: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: board.thread,
  },
  linkSolved: { flex: 1, paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.sm, backgroundColor: board.thread },
  linkName: { fontFamily: font.display, fontSize: 26, lineHeight: 32, color: '#FFF4EC', textTransform: 'uppercase' },
  hints: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  hintChip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.sm,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    gap: 2,
  },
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
    height: 52,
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
