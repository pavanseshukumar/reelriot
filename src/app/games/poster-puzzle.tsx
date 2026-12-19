import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Flag, Lightbulb, Pause, Play } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, LinearTransition } from 'react-native-reanimated';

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
  CLUE_COST,
  COLS,
  createInitialState,
  currentPoints,
  posterById,
  reducer,
  restore,
  ROWS,
  STAGE_BLUR,
  stageAt,
  tileLayout,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type Poster,
  type Stage,
  type State,
  type TurnSeconds,
} from '@/games/poster-puzzle/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Poster Puzzle';
/** After this many posters fail in one game, stop swapping on our own: probably offline. */
const MAX_AUTO_SWAPS = 6;

/** Action creator: the timestamp is taken when the guess is sent. */
const guessAction = (text: string): Action => ({ type: 'GUESS', text, now: Date.now() });

/** Poster Puzzle's own look: a cinema lobby frame with marquee bulbs. */
const lobby = { frame: '#1A1208', bulb: '#FFD978', bulbDim: '#5C4520' };

export default function PosterPuzzleScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('poster-puzzle', reducer, createInitialState, {
    version: VERSION,
    validate,
    restore,
  });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    ...COMMON_MESSAGES,
    wrong: (e) => [`Not "${String(e.guess)}". Keep guessing!`, 'wrong'],
    'poster-failed': () => ["That poster didn't load. Here's another"],
    'no-posters': () => ['No posters available', 'wrong'],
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
  if (state.phase === 'roundOver') return <RoundOver state={state} dispatch={dispatch} />;
  // Remount per poster and steal, so the guess box and loader reset.
  return <PlayView key={`${state.posterId}-${state.steal}`} state={state} dispatch={dispatch} />;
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
      blurb={`A Telugu movie poster, cut into tiles, swapped around and blurred. Halfway through the turn half the tiles snap back. Name it early for 100, after that for 50; each clue costs ${CLUE_COST}. Run out of time and the next team can steal. Posters come from Wikipedia, so this game needs internet.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() => dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, turnSeconds, rounds, seed: Math.random() })}>
      <OptionRow
        label="Turn timer"
        value={turnSeconds}
        onChange={setTurnSeconds}
        options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))}
      />
      <RoundsRow value={rounds} onChange={setRounds} />
    </SetupScreen>
  );
}

/* ---------- poster ---------- */

function usePosterWidth() {
  const { width } = useWindowDimensions();
  return Math.min(380, width - space.xl * 2 - space.md * 2);
}

/** The poster as a 4×5 grid of swapped tiles. Tiles glide to their new spots when the stage changes. */
function PosterTiles({ poster, stage, width }: { poster: Poster; stage: Stage; width: number }) {
  const height = (width * poster.h) / poster.w;
  const tw = width / COLS;
  const th = height / ROWS;
  const layout = tileLayout(poster.id, stage);
  // The blur works in the source image's pixels, so scale it to the poster file, not the screen.
  const blur = STAGE_BLUR[stage] * poster.w;
  return (
    <View style={{ width, height, overflow: 'hidden' }} accessibilityLabel="Scrambled movie poster">
      {layout.map((src, pos) => (
        <Animated.View
          key={src}
          // ease without overshoot: a spring flings edge tiles past the poster before they settle
          layout={LinearTransition.duration(520).easing(Easing.inOut(Easing.cubic))}
          style={[styles.tile, { left: (pos % COLS) * tw, top: Math.floor(pos / COLS) * th, width: tw, height: th }]}>
          <Image
            source={poster.poster}
            cachePolicy="memory-disk"
            contentFit="fill"
            transition={0}
            blurRadius={blur}
            style={{ position: 'absolute', left: -(src % COLS) * tw, top: -Math.floor(src / COLS) * th, width, height }}
          />
        </Animated.View>
      ))}
    </View>
  );
}

function Marquee({ children, lit }: { children: ReactNode; lit: boolean }) {
  const bulbs = Array.from({ length: 9 });
  return (
    <View style={styles.marquee}>
      <View style={styles.bulbs}>
        {bulbs.map((_, i) => (
          <View key={i} style={[styles.bulb, { backgroundColor: lit || i % 2 ? lobby.bulb : lobby.bulbDim }]} />
        ))}
      </View>
      {children}
      <View style={styles.bulbs}>
        {bulbs.map((_, i) => (
          <View key={i} style={[styles.bulb, { backgroundColor: lit || i % 2 === 0 ? lobby.bulb : lobby.bulbDim }]} />
        ))}
      </View>
    </View>
  );
}

/* ---------- play ---------- */

type LoadStatus = 'loading' | 'ready' | 'failed';

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const poster = posterById(state.posterId);
  const team = state.teams[state.activeTeam];
  const solo = state.settings.mode === 'solo';
  const width = usePosterWidth();
  const [guess, setGuess] = useState('');
  const [cluesOpen, setCluesOpen] = useState(false);
  const [load, setLoad] = useState<LoadStatus>('loading');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const autoSwap = state.failedIds.length < MAX_AUTO_SWAPS;

  // Fetch the poster before the turn starts; a dud is swapped for another.
  const url = poster?.poster;
  useEffect(() => {
    if (!url) return;
    let live = true;
    Image.prefetch(url, 'memory-disk').then((ok) => {
      if (!live) return;
      if (ok) setLoad('ready');
      else if (autoSwap) dispatch({ type: 'SWAP_POSTER', seed: Math.random(), failed: true });
      else setLoad('failed');
    });
    return () => {
      live = false;
    };
  }, [url, autoSwap, dispatch]);

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  if (!poster) return null;
  const roundLabel = state.steal ? 'Steal chance' : roundTitle(state.round, state.settings.rounds);

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={NAME} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={state.steal ? 'Steal chance: sharp poster, half time, half points' : roundLabel}
          team={team}
          solo={solo}
          hint={
            load === 'failed'
              ? "Posters aren't loading. Check your internet connection."
              : load === 'loading'
                ? 'Loading the poster…'
                : `Poster's ready: a film from the ${Math.floor(poster.year / 10) * 10}s.`
          }
          seconds={Math.round(state.clock.durationMs / 1000)}
          onStart={() => {
            dispatch({ type: 'START_TURN', now: Date.now() });
          }}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  const stage = stageAt(state, now);
  const points = currentPoints(state, now);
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
          <IconButton
            label={paused ? 'Resume' : 'Pause'}
            onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
            {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
          </IconButton>
        }
        pinned={
          // stays in view while the tall poster scrolls
          <View style={styles.statusRow}>
            <View style={styles.worth}>
              <T variant="label" tone="muted">
                Worth now
              </T>
              <T style={styles.worthNum}>{points}</T>
            </View>
            <TurnTimer clock={state.clock} now={now} />
          </View>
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

        {/* above the poster, which fills the screen: below it the clue button scrolls out of sight */}
        {!paused && (
          <>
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
            <ClueChips movie={poster} shown={state.clues} />
          </>
        )}

        {paused ? (
          <Animated.View entering={FadeIn} style={styles.paused}>
            <T variant="display">Paused</T>
            <T variant="body" tone="dim">
              The poster is hidden until you resume.
            </T>
            <Button size="lg" label="Resume" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
          </Animated.View>
        ) : (
          <Marquee lit={stage === 1}>
            <PosterTiles poster={poster} stage={stage} width={width} />
          </Marquee>
        )}

        {!paused && (
          <>
            {!state.steal && (
              <T variant="caption" tone="muted" style={styles.center}>
                {stage === 0 ? 'Half the tiles snap back at the halfway mark' : 'Half the tiles are back. Now worth 50'}
              </T>
            )}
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
          movie={poster}
          shown={state.clues}
          cost={CLUE_COST}
          onBuy={(clue) => dispatch({ type: 'BUY_CLUE', clue })}
        />
      </Screen>
    </KeyboardAvoider>
  );
}

function RoundOver({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const result = state.history[state.history.length - 1];
  const poster = posterById(state.posterId);
  const width = Math.round(usePosterWidth() * 0.55);
  const detail = poster
    ? [poster.year, poster.lead, poster.director && `dir. ${poster.director}`].filter(Boolean).join(' · ')
    : '';
  return (
    <Screen back kicker={roundTitle(state.round, state.settings.rounds)} title={NAME}>
      {result && (
        <RoundReveal result={result} teams={state.teams} solo={state.settings.mode === 'solo'} answer={result.label} detail={detail}>
          {poster && (
            <Image
              source={poster.poster}
              cachePolicy="memory-disk"
              contentFit="cover"
              transition={250}
              accessibilityLabel={`Poster for ${poster.title}`}
              style={[styles.revealPoster, { width, height: (width * poster.h) / poster.w }]}
            />
          )}
        </RoundReveal>
      )}
      <Scoreboard teams={state.teams} />
      <Button size="hero" label={roundsDone(state.settings.rounds, state.round) ? 'See results' : 'Next round'} fill onPress={() => dispatch({ type: 'NEXT_ROUND', seed: Math.random() })} />
      <Button size="lg" variant="secondary" label="End game" fill onPress={() => dispatch({ type: 'END_GAME' })} />
      <T variant="caption" tone="muted" style={styles.center}>
        Poster from Wikipedia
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
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  worth: { gap: 2 },
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: color.accent },
  marquee: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: lobby.frame,
    borderWidth: 2,
    borderColor: '#3D2C12',
  },
  bulbs: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: space.xs },
  bulb: { width: 8, height: 8, borderRadius: 4 },
  tile: { position: 'absolute', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.6)' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  section: { gap: space.sm },
  wrongList: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  wrongChip: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
  },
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
  paused: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xxxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
  },
  revealPoster: { borderRadius: radius.sm },
});
