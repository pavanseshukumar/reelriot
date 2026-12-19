import { router } from 'expo-router';
import { Flag, Lightbulb, Lock, Pause, Play, UserPlus } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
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
  canAddStar,
  CLUE_COST,
  clueSource,
  createInitialState,
  currentPoints,
  KINDS,
  movieById,
  personName,
  reducer,
  restore,
  shownPeople,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type CastMovie,
  type Kind,
  type State,
  type TurnSeconds,
} from '@/games/cast-call/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAMES: Record<Kind, string> = { stars: 'Star Pair', director: "Director's Cut" };

/** Opening-credits look: names in the accent colour on black, small-caps roles. */
const credits = { card: '#08070B', name: '#F3E6C4', role: '#B9A774', locked: '#3A3348' };

const guessAction = (text: string): Action => ({ type: 'GUESS', text, now: Date.now() });

export function CastCallGame({ kind }: { kind: Kind }) {
  const NAME = NAMES[kind];
  const [state, dispatch, hydrated] = usePersistentReducer(kind === 'stars' ? 'star-pair' : 'directors-cut', reducer, () => createInitialState(kind), {
    version: VERSION,
    validate,
    restore,
  });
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
    state.kind === 'stars'
      ? `Two actors from the same Telugu movie. Name the movie. Stuck? Add a star (up to two more, −${k.starCost} each, the lead comes last) or buy a clue: year, director or music (−${CLUE_COST}). Run out of time and the next team can steal for half.`
      : `The director and one actor from a Telugu movie. Name the movie. Stuck? Add the lead (−${k.starCost}) or buy a clue: year or music (−${CLUE_COST}). Run out of time and the next team can steal for half.`;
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

/** The credits card: "A film by" (Director's Cut), "Starring", and a locked slot per star still hidden. */
function CreditsCard({ kind, movie, extra }: { kind: Kind; movie: CastMovie; extra: number }) {
  const people = shownPeople(kind, movie, extra);
  const director = people.find((p) => p.role === 'director');
  const stars = people.filter((p) => p.role === 'star');
  const hidden = KINDS[kind].extras.length - extra;
  return (
    <View style={styles.card} accessibilityLabel={`${director ? `A film by ${director.name}. ` : ''}Starring ${stars.map((s) => s.name).join(', ')}`}>
      {director && (
        <View style={styles.block}>
          <T style={styles.role}>A film by</T>
          <T style={styles.name}>{director.name}</T>
        </View>
      )}
      <View style={styles.block}>
        <T style={styles.role}>Starring</T>
        {stars.map((s, i) => (
          <Animated.View key={s.name} entering={i >= KINDS[kind].start.length ? FadeInDown.springify() : undefined}>
            <T style={styles.name}>{s.name}</T>
          </Animated.View>
        ))}
        {Array.from({ length: hidden }, (_, i) => (
          <View key={`h${i}`} style={styles.lockedRow}>
            <Lock size={16} color={credits.locked} />
            <View style={styles.lockedBar} />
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
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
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
          onStart={() => {
            dispatch({ type: 'START_TURN', now: Date.now() });
          }}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  const source = clueSource(state.kind, movie);
  const cluesLeft = k.clues.filter((c) => !state.clues.includes(c) && source?.[c] != null).length;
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
                ref={inputRef}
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
            <CreditsCard kind={state.kind} movie={movie} extra={state.extra} />
            <ClueChips movie={source} shown={state.clues} />
            <View style={styles.actions}>
              <Button
                variant="secondary"
                label={canAddStar(state) ? `Add a star · −${k.starCost}` : 'All stars shown'}
                icon={<UserPlus size={18} color={color.text} />}
                onPress={() => dispatch({ type: 'ADD_STAR' })}
                disabled={!canAddStar(state)}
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
  const cast = movie ? movie.c.slice(0, 4).map(personName).filter(Boolean).join(' · ') : '';
  const facts = movie
    ? [movie.year, movie.director && `dir. ${movie.director}`, movie.music && `music ${movie.music}`].filter(Boolean).join(' · ')
    : '';
  return (
    <Screen back kicker={roundTitle(state.round, state.settings.rounds)} title={name}>
      {result && movie && (
        <RoundReveal
          result={result}
          teams={state.teams}
          solo={state.settings.mode === 'solo'}
          answer={result.label}
          detail={[cast, facts].filter(Boolean).join('\n')}
        />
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
  center: { textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  worth: { gap: 2 },
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: color.accent },
  card: {
    alignItems: 'center',
    gap: space.xl,
    paddingVertical: space.xxl,
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    backgroundColor: credits.card,
    borderWidth: 1,
    borderColor: color.line,
  },
  block: { alignItems: 'center', gap: space.sm },
  role: { fontFamily: font.bold, fontSize: 13, letterSpacing: 3, textTransform: 'uppercase', color: credits.role },
  name: { fontFamily: font.display, fontSize: 32, lineHeight: 38, color: credits.name, textAlign: 'center', textTransform: 'uppercase' },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 38 },
  lockedBar: { width: 140, height: 10, borderRadius: 5, backgroundColor: credits.locked },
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
