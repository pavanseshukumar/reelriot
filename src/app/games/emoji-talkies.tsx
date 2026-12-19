import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { useExitGuard } from '@/components/game/use-exit-guard';
import { router } from 'expo-router';
import { Flag, Lightbulb, Pause, Play } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { ClueChips, CluePicker } from '@/components/game/clue-picker';
import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { Scoreboard } from '@/components/game/scoreboard';
import { TeamBadge } from '@/components/game/team-badge';
import { draftFromTeams, TeamSetup, type TeamDraft } from '@/components/game/team-setup';
import { TurnTimer } from '@/components/game/turn-timer';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { T } from '@/components/ui/text';
import { useToast } from '@/components/ui/toast';
import { emojiTiles } from '@/data';
import {
  CLUE_COST,
  createInitialState,
  currentPoints,
  puzzleById,
  reducer,
  restore,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type State,
  type TurnSeconds,
} from '@/games/emoji-talkies/engine';
import { RoundsRow } from '@/components/game/setup-screen';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space, touch } from '@/theme/tokens';

const NAME = 'Emoji Talkies';

export default function EmojiTalkiesScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('emoji-talkies', reducer, createInitialState, {
    version: VERSION,
    validate,
    restore,
  });
  useExitGuard(state, dispatch);
  useEventToasts(state);

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;

  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} />;

  if (state.phase === 'finished') {
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results
          teams={state.teams}
          rows={state.history.map((r) => ({
            key: `${r.round}`,
            label: `${r.round}. ${r.title}`,
            detail:
              r.outcome === 'solved' ? (r.steal ? 'Stolen' : 'Solved') : r.outcome === 'revealed' ? 'Revealed' : 'Unsolved',
            teamId: r.teamId,
            points: r.points,
          }))}
          onNewGame={() => dispatch({ type: 'NEW_GAME' })}
          onExit={() => router.dismissTo('/')}
        />
      </Screen>
    );
  }

  // Remount per puzzle and per steal, so the typed guess and open sheets reset.
  return <PlayView key={`${state.puzzleId}-${state.steal}`} state={state} dispatch={dispatch} />;
}

/* ---------- setup ---------- */

function Setup({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const [draft, setDraft] = useState<TeamDraft>(() =>
    draftFromTeams(state.settings.mode, state.settings.mode === 'teams' ? state.teams.map((t) => t.name) : []),
  );
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(state.settings.turnSeconds);
  const [rounds, setRounds] = useState<number>(state.settings.rounds ?? 5);

  return (
    <Screen back kicker="New game" title={NAME}>
      <T variant="body" tone="dim">
        A movie spelled out in emoji stickers, from what the title means or a famous scene. Type the title: it&apos;s
        worth 100 at the start and slides to 40. Clues cost {CLUE_COST}.
      </T>
      <TeamSetup value={draft} onChange={setDraft} />
      <View style={styles.section}>
        <T variant="label" tone="muted">
          Turn length
        </T>
        <Segmented
          label="Turn length"
          value={turnSeconds}
          onChange={setTurnSeconds}
          options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))}
        />
      </View>
      <RoundsRow value={rounds} onChange={setRounds} />
      <Button
        size="hero"
        label="Start game"
        fill
        onPress={() =>
          dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, turnSeconds, rounds, seed: Math.random() })
        }
      />
    </Screen>
  );
}

/* ---------- playing / round over ---------- */

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const puzzle = puzzleById(state.puzzleId);
  const team = state.teams[state.activeTeam];
  const solo = state.settings.mode === 'solo';
  const [guess, setGuess] = useState('');
  const [cluesOpen, setCluesOpen] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  if (!puzzle) return null;
  const tiles = emojiTiles(puzzle);
  const roundLabel = state.steal ? 'Steal chance' : roundTitle(state.round, state.settings.rounds);
  const kicker = solo ? roundLabel : `${roundLabel} · ${team.name}`;

  if (state.phase === 'roundOver' && state.result) {
    return <RoundOver state={state} dispatch={dispatch} />;
  }

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? "Get ready" : "Up next"} title={NAME} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={state.steal ? 'Steal chance: half time, half points' : roundLabel}
          team={team}
          solo={solo}
          hint={`${tiles.length} emoji stickers${puzzle.year ? `, a film from the ${Math.floor(puzzle.year / 10) * 10}s` : ''}.`}
          seconds={Math.round(state.clock.durationMs / 1000)}
          onStart={() => {
            dispatch({ type: 'START_TURN', now: Date.now() });
          }}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  const points = currentPoints(state, now);
  const submit = () => {
    if (!guess.trim()) return;
    dispatch({ type: 'GUESS', text: guess, now: Date.now() });
    setGuess('');
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen
        back
        kicker={kicker}
        title={NAME}
        right={
          <IconButton
            label={paused ? 'Resume' : 'Pause'}
            onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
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
                blurOnSubmit={false}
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
            <T style={styles.worthNum}>{points}</T>
          </View>
          <TurnTimer clock={state.clock} now={now} />
        </View>

        {paused ? (
          <Animated.View entering={FadeIn} style={styles.paused}>
            <T variant="display">Paused</T>
            <T variant="body" tone="dim">
              The stickers are hidden until you resume.
            </T>
            <Button
              size="lg"
              label="Resume"
              onPress={() => dispatch({ type: 'RESUME', now: Date.now() })}
              icon={<Play size={18} color={color.accentInk} />}
            />
          </Animated.View>
        ) : (
          <View style={styles.stickers} accessibilityLabel={`Emoji clue: ${tiles.join(' ')}`}>
            {tiles.map((e, i) => (
              <Animated.View
                key={`${state.puzzleId}-${i}`}
                entering={ZoomIn.delay(i * 90).springify()}
                style={[styles.sticker, { transform: [{ rotate: `${i % 2 ? 4 : -4}deg` }] }]}>
                <T style={styles.emoji}>{e}</T>
              </Animated.View>
            ))}
          </View>
        )}

        {!paused && (
          <>
            <ClueChips movie={puzzle} shown={state.clues} />
            <View style={styles.actions}>
              <Button
                variant="secondary"
                label={`Buy a clue · −${CLUE_COST}`}
                icon={<Lightbulb size={18} color={color.text} />}
                onPress={() => setCluesOpen(true)}
                disabled={state.clues.length >= 4}
              />
              <Button
                variant="ghost"
                label="Give up"
                icon={<Flag size={18} color={color.textDim} />}
                onPress={() => dispatch({ type: 'GIVE_UP' })}
              />
            </View>
            {state.wrong.length > 0 && (
              <View style={styles.section}>
                <T variant="label" tone="muted">
                  Already guessed
                </T>
                <View style={styles.wrongList}>
                  {state.wrong.map((w) => (
                    <View key={w} style={styles.wrongChip}>
                      <T variant="caption" tone="dim" style={styles.strike}>
                        {w}
                      </T>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </>
        )}
        <CluePicker
          open={cluesOpen}
          onClose={() => setCluesOpen(false)}
          movie={puzzle}
          shown={state.clues}
          cost={CLUE_COST}
          onBuy={(clue) => dispatch({ type: 'BUY_CLUE', clue })}
        />
      </Screen>
    </KeyboardAvoider>
  );
}

function RoundOver({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const r = state.result!;
  const puzzle = puzzleById(r.puzzleId);
  const winner = state.teams.find((t) => t.id === r.teamId);
  const headline =
    r.outcome === 'solved' ? (state.settings.mode === 'solo' ? 'Got it!' : `${winner?.name} got it!`) : r.outcome === 'revealed' ? 'Revealed' : "Time's up";

  return (
    <Screen back kicker={roundTitle(state.round, state.settings.rounds)} title={NAME}>
      <Animated.View entering={ZoomIn.springify()} style={styles.reveal}>
        <T variant="label" style={{ color: r.outcome === 'solved' ? '#86EFAC' : color.textMuted }}>
          {headline}
        </T>
        <View style={styles.revealStickers}>
          {puzzle && emojiTiles(puzzle).map((e, i) => <T key={i} style={styles.emojiSmall}>{e}</T>)}
        </View>
        <T variant="hero" style={styles.center}>
          {r.title}
        </T>
        {puzzle && (
          <T variant="body" tone="dim" style={styles.center}>
            {[puzzle.year, puzzle.lead, puzzle.director && `dir. ${puzzle.director}`].filter(Boolean).join(' · ')}
          </T>
        )}
        {r.outcome === 'solved' && (
          <View style={styles.pointsRow}>
            {winner && state.settings.mode === 'teams' && <TeamBadge team={winner} />}
            <T style={styles.worthNum}>+{r.points}</T>
            {r.steal && (
              <T variant="label" tone="accent">
                Steal
              </T>
            )}
          </View>
        )}
      </Animated.View>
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

/* ---------- events → toasts + haptics ---------- */

function useEventToasts(state: State) {
  const toast = useToast();
  const seen = useRef<number | null>(null);
  useEffect(() => {
    const e = state.lastEvent;
    if (!e || e.seq === seen.current) return;
    seen.current = e.seq;
    switch (e.type) {
      case 'wrong':
        toast(`Not "${String(e.guess)}". Keep guessing!`, 'wrong');
        break;
      case 'solved':
        toast(`Correct! +${String(e.points)}`, 'right');
        break;
      case 'timeout-steal':
        toast(`Time's up! ${String(e.teamName)} can steal`, 'wrong');
        break;
      case 'timeout':
        toast("Time's up!", 'wrong');
        break;
      case 'movies-recycled':
        toast('All movies played. Reshuffling the list');
        break;
      case 'no-puzzles':
        toast('No emoji puzzles found in the data file', 'wrong');
        break;
    }
  }, [state.lastEvent, toast]);
}

/* ---------- styles ---------- */

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.bg },
  section: { gap: space.sm },
  statusRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  worth: { gap: 2 },
  worthNum: { fontFamily: font.display, fontSize: 48, lineHeight: 54, color: color.accent, fontVariant: ['tabular-nums'] },
  /** Emoji Talkies' own look: paper stickers slapped on the dark screen. */
  stickers: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.lg,
    paddingVertical: space.xxl,
  },
  sticker: {
    width: 92,
    height: 92,
    borderRadius: radius.lg,
    backgroundColor: '#FBF7EF',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  emoji: { fontSize: 50, lineHeight: 60 },
  emojiSmall: { fontSize: 30, lineHeight: 38 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  wrongList: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  wrongChip: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.line,
  },
  strike: { textDecorationLine: 'line-through' },
  guessBar: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.md,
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
  paused: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xxxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
  },
  reveal: {
    alignItems: 'center',
    gap: space.md,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  revealStickers: { flexDirection: 'row', gap: space.sm },
  center: { textAlign: 'center' },
  pointsRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
