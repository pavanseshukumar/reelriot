import { router } from 'expo-router';
import { Delete, Flag, Lightbulb, Pause, Play, Shuffle, Sparkles, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { ClueChips, CluePicker } from '@/components/game/clue-picker';
import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { breakdownRows, movieLine, RoundReveal } from '@/components/game/round-reveal';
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
  HINT_COST,
  isFull,
  placedIds,
  letters,
  MAX_HINTS,
  MIN_LEFT,
  movieById,
  reducer,
  restore,
  TURN_OPTIONS,
  validate,
  VERSION,
  wordLengths,
  type Action,
  type State,
  type TurnSeconds,
} from '@/games/jumble-rumble/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Jumble Rumble';

/** Jumble Rumble's own look: wooden letter tiles on a felt tabletop. */
const wood = { face: '#E9C98F', edge: '#B98A48', ink: '#3A2410', felt: '#14231C', feltLine: '#22392D' };

export default function JumbleRumbleScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('jumble-rumble', reducer, createInitialState, {
    version: VERSION,
    validate,
    restore,
  });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    ...COMMON_MESSAGES,
    'wrong-steal': (e) => [`Not quite! ${String(e.teamName)} can steal`, 'wrong'],
    wrong: () => ['Not quite!', 'wrong'],
    'no-movies': () => ['No movies available to play', 'wrong'],
  });

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} />;
  if (state.phase === 'finished') {
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results
          teams={state.teams}
          rows={breakdownRows(state.history)}
          onNewGame={() => dispatch({ type: 'NEW_GAME' })}
          onExit={() => router.dismissTo('/')}
        />
      </Screen>
    );
  }
  if (state.phase === 'roundOver' && state.result) {
    return (
      <Screen back kicker={roundTitle(state.round, state.settings.rounds)} title={NAME}>
        <RoundReveal
          result={state.result}
          teams={state.teams}
          solo={state.settings.mode === 'solo'}
          answer={movieById(state.movieId)?.title ?? state.answer}
          detail={movieLine(movieById(state.movieId))}
        />
        <Scoreboard teams={state.teams} />
        <Button size="hero" label={roundsDone(state.settings.rounds, state.round) ? 'See results' : 'Next round'} fill onPress={() => dispatch({ type: 'NEXT_ROUND', seed: Math.random() })} />
        <Button size="lg" variant="secondary" label="End game" fill onPress={() => dispatch({ type: 'END_GAME' })} />
      </Screen>
    );
  }
  return <Board key={`${state.movieId}-${state.steal}`} state={state} dispatch={dispatch} />;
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
      blurb={`A Telugu movie title, broken into shuffled letter tiles. Tap them into order before the clock runs out: 100 points plus every second left. Hints cost ${HINT_COST}. A wrong answer hands the next team a steal.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() =>
        dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, turnSeconds, rounds, seed: Math.random() })
      }>
      <OptionRow
        label="Turn length"
        value={turnSeconds}
        onChange={setTurnSeconds}
        options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))}
      />
      <RoundsRow value={rounds} onChange={setRounds} />
    </SetupScreen>
  );
}

function Board({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const { width } = useWindowDimensions();
  const [cluesOpen, setCluesOpen] = useState(false);
  const movie = movieById(state.movieId);
  const team = state.teams[state.activeTeam];
  const solo = state.settings.mode === 'solo';
  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  const words = wordLengths(state.answer);
  const roundLabel = state.steal ? 'Steal chance' : roundTitle(state.round, state.settings.rounds);

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? "Get ready" : "Up next"} title={NAME}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={state.steal ? 'Steal chance: half time, half points' : roundLabel}
          team={team}
          solo={solo}
          hint={`${letters(state.answer).length} letters in ${words.length} ${words.length === 1 ? 'word' : 'words'}.`}
          seconds={Math.round(state.clock.durationMs / 1000)}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  // Size tiles so the longest word fits on one line inside the table (screen padding, table padding, border).
  const longest = Math.max(...words, 4);
  const inner = width - space.xl * 2 - space.lg * 2 - 2;
  const gap = longest > 10 ? 4 : 6;
  const size = Math.max(18, Math.min(48, Math.floor((inner - (longest - 1) * gap) / longest)));
  const unlockedLeft = state.locked.filter((l) => !l).length;
  const canHint = state.hints < MAX_HINTS;

  // Slot indices grouped by word, e.g. [3, 2] → [[0, 1, 2], [3, 4]].
  const rows = words.map((len, w) => {
    const start = words.slice(0, w).reduce((a, b) => a + b, 0);
    return Array.from({ length: len }, (_, k) => start + k);
  });
  const tileOf = (id: number | null) => state.tiles.find((t) => t.id === id);
  const placed = placedIds(state);

  return (
    <Screen
      back
      kicker={solo ? roundLabel : `${roundLabel} · ${team.name}`}
      title={NAME}
      right={
        <IconButton
          label={paused ? 'Resume' : 'Pause'}
          onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
          {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
        </IconButton>
      }>
      <View style={styles.statusRow}>
        <View>
          <T variant="label" tone="muted">
            Worth now
          </T>
          <T style={styles.worth}>{currentPoints(state, now)}</T>
        </View>
        <TurnTimer clock={state.clock} now={now} />
      </View>

      {paused ? (
        <Animated.View entering={FadeIn} style={styles.paused}>
          <T variant="display">Paused</T>
          <T variant="body" tone="dim">
            The tiles are hidden until you resume.
          </T>
          <Button label="Resume" size="lg" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
        </Animated.View>
      ) : (
        <View style={styles.table}>
          <View style={styles.answer} accessibilityLabel="Answer slots">
            {rows.map((row, r) => (
              <View key={r} style={[styles.word, { gap }]}>
                {row.map((i) => {
                  const tile = tileOf(state.slots[i]);
                  const locked = state.locked[i];
                  return (
                    <Pressable
                      key={i}
                      accessibilityRole="button"
                      accessibilityLabel={
                        tile ? `Slot ${i + 1}: ${tile.ch}${locked ? ', revealed' : ', tap to remove'}` : `Slot ${i + 1}: empty`
                      }
                      disabled={!tile || locked}
                      onPress={() => dispatch({ type: 'REMOVE', slot: i })}
                      style={[styles.slot, { width: size, height: size + 6 }, tile && styles.slotFilled]}>
                      {tile && (
                        <Animated.View
                          entering={ZoomIn.duration(140)}
                          style={[styles.tile, { width: size, height: size + 6 }, locked && styles.tileLocked]}>
                          <T style={[styles.tileText, { fontSize: size * 0.55 }]}>{tile.ch}</T>
                        </Animated.View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          <View style={[styles.tray, { minHeight: size + 6, gap }]} accessibilityLabel="Letter tiles">
            {/* Every tile keeps its place in the tray; a used one leaves its letter faded there, so nothing jumps. */}
            {state.tiles.map((t) => {
              const used = placed.has(t.id);
              return (
                <Pressable
                  key={t.id}
                  accessibilityRole="button"
                  accessibilityLabel={used ? `Letter ${t.ch}, used` : `Letter ${t.ch}`}
                  accessibilityState={{ disabled: used }}
                  disabled={used}
                  onPress={() => dispatch({ type: 'PLACE', tileId: t.id })}
                  style={({ pressed }) => [
                    styles.tile,
                    { width: size, height: size + 6 },
                    used && styles.tileUsed,
                    pressed && !used && styles.pressed,
                  ]}>
                  <T style={[styles.tileText, { fontSize: size * 0.55 }, used && styles.tileTextUsed]}>{t.ch}</T>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.tools}>
            <IconButton label="Shuffle tiles" onPress={() => dispatch({ type: 'SHUFFLE', seed: Math.random() })}>
              <Shuffle size={20} color={color.text} />
            </IconButton>
            <IconButton label="Clear" onPress={() => dispatch({ type: 'CLEAR' })}>
              <X size={20} color={color.text} />
            </IconButton>
            <IconButton label="Backspace" onPress={() => dispatch({ type: 'BACKSPACE' })}>
              <Delete size={20} color={color.text} />
            </IconButton>
          </View>
        </View>
      )}

      {!paused && (
        <>
          <Button
            size="hero"
            label="Submit"
            fill
            disabled={!isFull(state)}
            onPress={() => dispatch({ type: 'SUBMIT', now: Date.now() })}
          />
          <ClueChips movie={movie} shown={state.clues} />
          <View style={styles.hintRow}>
            <T variant="caption" tone="muted">
              Hints {state.hints}/{MAX_HINTS} · −{HINT_COST} each
            </T>
          </View>
          <View style={styles.actions}>
            <Button
              variant="secondary"
              label="Reveal a letter"
              icon={<Sparkles size={18} color={color.text} />}
              disabled={!canHint || unlockedLeft - 1 < MIN_LEFT}
              onPress={() => dispatch({ type: 'REVEAL_LETTER' })}
            />
            <Button
              variant="secondary"
              label="Buy a clue"
              icon={<Lightbulb size={18} color={color.text} />}
              disabled={!canHint}
              onPress={() => setCluesOpen(true)}
            />
          </View>
          <Button
            variant="ghost"
            label="Give up"
            icon={<Flag size={18} color={color.textDim} />}
            onPress={() => dispatch({ type: 'GIVE_UP' })}
          />
        </>
      )}
      <CluePicker
        open={cluesOpen}
        onClose={() => setCluesOpen(false)}
        movie={movie}
        shown={state.clues}
        cost={HINT_COST}
        onBuy={(clue) => dispatch({ type: 'BUY_CLUE', clue })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  statusRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  worth: { fontFamily: font.display, fontSize: 48, lineHeight: 54, color: color.accent, fontVariant: ['tabular-nums'] },
  table: {
    gap: space.xl,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: wood.felt,
    borderWidth: 1,
    borderColor: wood.feltLine,
  },
  answer: { gap: space.md, alignItems: 'center' },
  word: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', maxWidth: '100%' },
  slot: {
    borderRadius: 8,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#4C6B5B',
  },
  slotFilled: { borderWidth: 0 },
  tray: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  tile: {
    borderRadius: 8,
    backgroundColor: wood.face,
    borderBottomWidth: 4,
    borderBottomColor: wood.edge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileUsed: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: wood.feltLine,
    borderBottomWidth: 2,
    borderBottomColor: wood.feltLine,
  },
  tileTextUsed: { color: '#4C6B5B' },
  tileLocked: { backgroundColor: color.accent, borderBottomColor: '#B7862A' },
  tileText: { fontFamily: font.display, color: wood.ink },
  pressed: { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
  tools: { flexDirection: 'row', justifyContent: 'center', gap: space.lg },
  hintRow: { alignItems: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  paused: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xxxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
  },
});
