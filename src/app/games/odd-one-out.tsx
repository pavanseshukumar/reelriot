import { router } from 'expo-router';
import { Flag, Pause, Play } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';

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
import { filmById, personName, ROLE_LABEL } from '@/games/missing-link/engine';
import {
  createInitialState,
  PICK_POINTS,
  reducer,
  restore,
  TURN_OPTIONS,
  validate,
  VERSION,
  worthNow,
  type Action,
  type Puzzle,
  type State,
  type TurnSeconds,
} from '@/games/odd-one-out/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Odd One Out';
/** Four ticket stubs; the odd one gets torn off. */
const stub = { bg: '#F4E3C1', ink: '#2A2117', dim: '#7A6748', odd: '#FF6F59', linked: '#A8EBC9', struck: '#6B6170' };

export default function OddOneOutScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('odd-one-out', reducer, createInitialState, { version: VERSION, validate, restore });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    ...COMMON_MESSAGES,
    'odd-wrong': () => ['Not that one', 'wrong'],
    'odd-wrong-steal': (e) => [`Not that one! ${String(e.teamName)} can steal`, 'wrong'],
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
      blurb={`Four Telugu movies. Three share a person: a star, the director or the music director. Tap the odd one out for ${PICK_POINTS}. Right or wrong, you'll see who links the other three. Tap the wrong one and the next team can steal for half.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() => dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, turnSeconds, rounds, seed: Math.random() })}>
      <OptionRow label="Turn timer" value={turnSeconds} onChange={setTurnSeconds} options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))} />
      <RoundsRow value={rounds} onChange={setRounds} />
    </SetupScreen>
  );
}

/** The four films. Tappable while picking; after, the odd one is marked and the three are linked. */
function Stubs({
  puzzle,
  struck,
  found,
  onPick,
}: {
  puzzle: Puzzle;
  struck: string[];
  found: boolean;
  onPick?: (id: string) => void;
}) {
  return (
    <View style={styles.grid}>
      {puzzle.films.map((id, i) => {
        const film = filmById(id);
        const isStruck = struck.includes(id);
        const isOdd = found && id === puzzle.oddId;
        const isLinked = found && id !== puzzle.oddId;
        return (
          <Animated.View key={id} entering={FadeInDown.delay(i * 70).springify()} style={styles.cell}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${film?.title}, ${film?.year}${isStruck ? ', not the odd one' : ''}`}
              disabled={!onPick || isStruck || found}
              onPress={() => onPick?.(id)}
              style={({ pressed }) => [
                styles.stub,
                pressed && styles.pressed,
                isStruck && styles.stubStruck,
                isOdd && styles.stubOdd,
                isLinked && styles.stubLinked,
              ]}>
              {isOdd && (
                <Animated.View entering={ZoomIn} style={styles.oddTag}>
                  <T variant="label" style={{ color: color.accentInk }}>
                    Odd one
                  </T>
                </Animated.View>
              )}
              <T style={[styles.stubTitle, isStruck && styles.strike]} numberOfLines={3} adjustsFontSizeToFit>
                {film?.title}
              </T>
              <T style={styles.stubYear}>{film?.year}</T>
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const puzzle = state.puzzle;
  const team = state.teams[state.activeTeam];
  const solo = state.settings.mode === 'solo';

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
          hint="Four movies. Three share a person. Spot the one that doesn't."
          seconds={Math.round(state.clock.durationMs / 1000)}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';

  return (
    <Screen
      back
      kicker={solo ? roundLabel : `${roundLabel} · ${team.name}`}
      title={NAME}
      right={
        <IconButton label={paused ? 'Resume' : 'Pause'} onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
          {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
        </IconButton>
      }>
      <View style={styles.statusRow}>
        <View style={styles.worth}>
          <T variant="label" tone="muted">
            Odd one worth
          </T>
          <T style={styles.worthNum}>{worthNow(state)}</T>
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
          <T variant="bodyStrong" tone="dim" style={styles.center}>
            Tap the movie that doesn’t belong.
          </T>
          <Stubs puzzle={puzzle} struck={state.struck} found={false} onPick={(id) => dispatch({ type: 'PICK', filmId: id, now: Date.now() })} />
          <Button variant="ghost" label="Give up" icon={<Flag size={18} color={color.textDim} />} onPress={() => dispatch({ type: 'GIVE_UP' })} />
        </>
      )}
    </Screen>
  );
}

function RoundOver({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const result = state.history[state.history.length - 1];
  const puzzle = state.puzzle;
  const odd = puzzle ? (filmById(puzzle.oddId)?.title ?? '') : '';
  const detail = puzzle ? `The other three all have ${personName(puzzle.person)}, ${ROLE_LABEL[puzzle.role]}.` : '';
  return (
    <Screen back kicker={roundTitle(state.round, state.settings.rounds)} title={NAME}>
      {result && puzzle && (
        <RoundReveal result={result} teams={state.teams} solo={state.settings.mode === 'solo'} answer={`Odd one: ${odd}`} detail={detail}>
          <Stubs puzzle={puzzle} struck={state.struck} found />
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

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  worth: { gap: 2 },
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: color.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignSelf: 'stretch' },
  cell: { width: '48.5%' },
  stub: {
    minHeight: 120,
    justifyContent: 'space-between',
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: stub.bg,
    borderWidth: 3,
    borderColor: stub.bg,
    borderStyle: 'dashed',
  },
  stubStruck: { backgroundColor: stub.struck, borderColor: stub.struck, opacity: 0.55 },
  stubOdd: { borderColor: stub.odd, borderStyle: 'solid' },
  stubLinked: { borderColor: stub.linked, borderStyle: 'solid' },
  pressed: { transform: [{ scale: 0.97 }] },
  oddTag: {
    position: 'absolute',
    top: -10,
    right: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: stub.odd,
    zIndex: 1,
  },
  stubTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 27, color: stub.ink, textTransform: 'uppercase' },
  stubYear: { fontFamily: font.bold, fontSize: 14, color: stub.dim },
  strike: { textDecorationLine: 'line-through' },
  paused: { alignItems: 'center', gap: space.md, paddingVertical: space.xxxl, borderRadius: radius.xl, backgroundColor: color.surface },
});
