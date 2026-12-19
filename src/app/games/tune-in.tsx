import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Flag, Lightbulb, Pause, Play } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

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
import { useClip } from '@/components/game/use-clip';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import {
  CLUE_COST,
  createInitialState,
  currentPoints,
  HEARD_STEPS,
  MAX_FAILED,
  reducer,
  restore,
  songById,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type State,
  type TurnSeconds,
} from '@/games/tune-in/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Tune In';
const CLIP_SECONDS = 30;

/** Action creator: the timestamp is taken when the guess is sent. */
const guessAction = (text: string): Action => ({ type: 'GUESS', text, now: Date.now() });

/** Tune In's own look: an old radio dial, amber glass on walnut. */
const radio = { wood: '#2A1A10', glass: '#1C1408', glow: '#FFB347', tick: '#7A5A2E', needle: '#FF5A36' };

export default function TuneInScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('tune-in', reducer, createInitialState, {
    version: VERSION,
    validate,
    restore,
  });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    ...COMMON_MESSAGES,
    wrong: (e) => [`Not "${String(e.guess)}". Keep guessing!`, 'wrong'],
    'song-failed': () => ["That clip didn't load. Here's another song"],
    'no-songs': () => ['No songs available', 'wrong'],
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
  // Remount per song and steal: a fresh player, so a steal hears the clip from the top.
  return <PlayView key={`${state.songId}-${state.steal}`} state={state} dispatch={dispatch} />;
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
      blurb={`Hear a 30-second clip of a Telugu film song and name the movie (not the song). Play and pause as you like: name it within 5 seconds of clip for 100, 10 for 75, 20 for 50, after that 25. The clue costs ${CLUE_COST}. Run out of time and the next team can steal. Clips stream from iTunes, so this needs internet.`}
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

/** The dial: worth zones along the band, the needle at the furthest second heard. */
function Dial({ position, heard }: { position: number; heard: number }) {
  const pct = (s: number) => `${Math.min(100, (s / CLIP_SECONDS) * 100)}%` as const;
  const zones = HEARD_STEPS.map((step, i) => ({
    from: i === 0 ? 0 : Math.min(CLIP_SECONDS, HEARD_STEPS[i - 1].upTo),
    to: Math.min(CLIP_SECONDS, step.upTo),
    points: step.points,
  }));
  return (
    <View style={styles.dial} accessibilityLabel={`Clip at ${Math.floor(position)} seconds; furthest heard ${heard} seconds`}>
      <View style={styles.zones}>
        {zones.map((z) => (
          <View key={z.points} style={[styles.zone, { left: pct(z.from), width: pct(z.to - z.from) }]}>
            <T style={[styles.zoneText, heard > z.to && styles.zoneGone]}>{z.points}</T>
          </View>
        ))}
      </View>
      <View style={styles.band}>
        {Array.from({ length: CLIP_SECONDS + 1 }, (_, s) => (
          <View key={s} style={[styles.tick, { left: pct(s), height: s % 5 === 0 ? 18 : 9 }]} />
        ))}
        <View style={[styles.heardFill, { width: pct(heard) }]} />
        <View style={[styles.needle, { left: pct(position) }]} />
      </View>
      <View style={styles.dialScale}>
        {[0, 5, 10, 20, 30].map((s) => (
          <T key={s} style={[styles.scaleText, { left: pct(s) }]}>
            {s}s
          </T>
        ))}
      </View>
    </View>
  );
}

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const song = songById(state.songId);
  const team = state.teams[state.activeTeam];
  const solo = state.settings.mode === 'solo';
  const [guess, setGuess] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const autoSwap = state.failedIds.length < MAX_FAILED;

  const clip = useClip(song?.preview ?? null, state.clock, () => {
    if (state.clock.status === 'ready' && autoSwap && !state.steal) dispatch({ type: 'SWAP_SONG', seed: Math.random(), failed: true });
    else setLoadFailed(true);
  });
  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  // Report how far into the clip they've got; the engine only moves it forward.
  const second = Math.floor(clip.status.currentTime);
  useEffect(() => {
    if (second > state.heard) dispatch({ type: 'HEARD', seconds: second });
  }, [second, state.heard, dispatch]);

  if (!song) return null;
  const roundLabel = state.steal ? 'Steal chance' : roundTitle(state.round, state.settings.rounds);

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={NAME} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={state.steal ? 'Steal chance: clip from the top, half points' : roundLabel}
          team={team}
          solo={solo}
          hint={
            loadFailed
              ? "Clips aren't loading. Check your internet connection."
              : clip.ready
                ? 'Clip loaded. Start, then press play when you are ready to listen.'
                : 'Tuning in to the clip…'
          }
          seconds={Math.round(state.clock.durationMs / 1000)}
          disabled={!clip.ready}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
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
        footer={
          !paused && (
            <View style={styles.guessBar}>
              <TextInput
                ref={inputRef}
                value={guess}
                onChangeText={setGuess}
                onSubmitEditing={submit}
                placeholder="Which movie is it from?"
                placeholderTextColor={color.textMuted}
                autoCorrect={false}
                autoCapitalize="words"
                returnKeyType="send"
                submitBehavior="submit"
                accessibilityLabel="Your guess: the movie"
                style={styles.input}
              />
              <Button size="lg" label="Guess" onPress={submit} disabled={!guess.trim()} />
            </View>
          )
        }>
        <View style={styles.statusRow}>
          <View>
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
          <View style={styles.radio}>
            <Dial position={clip.status.currentTime} heard={state.heard} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={clip.status.playing ? 'Pause the clip' : 'Play the clip'}
              onPress={clip.toggle}
              style={({ pressed }) => [styles.knob, pressed && styles.knobPressed]}>
              {clip.status.playing ? (
                <Pause size={40} color={radio.wood} fill={radio.wood} />
              ) : (
                <Play size={40} color={radio.wood} fill={radio.wood} style={styles.playNudge} />
              )}
            </Pressable>
            <T variant="caption" style={styles.radioHint}>
              {state.heard === 0 ? 'Press play. Stop as soon as you know it' : `Heard up to ${state.heard}s of the clip`}
            </T>
          </View>
        )}

        {!paused && (
          <>
            {state.clue && (
              <View style={styles.clue}>
                <T variant="label" tone="muted">
                  Clue
                </T>
                <T variant="bodyStrong">
                  Music by {song.composer} · {song.year}
                </T>
              </View>
            )}
            <View style={styles.actions}>
              <Button
                variant="secondary"
                label={`Clue: composer & year · −${CLUE_COST}`}
                icon={<Lightbulb size={18} color={color.text} />}
                disabled={state.clue}
                onPress={() => dispatch({ type: 'BUY_CLUE' })}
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
      </Screen>
    </KeyboardAvoider>
  );
}

function RoundOver({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const result = state.history[state.history.length - 1];
  const song = songById(state.songId);
  return (
    <Screen back kicker={roundTitle(state.round, state.settings.rounds)} title={NAME}>
      {result && song && (
        <RoundReveal
          result={result}
          teams={state.teams}
          solo={state.settings.mode === 'solo'}
          answer={song.movie}
          detail={`"${song.title}" · ${song.year} · music ${song.composer}${song.singers.length ? ` · sung by ${song.singers.join(', ')}` : ''}`}>
          {song.artwork && (
            <Image source={song.artwork} style={styles.artwork} contentFit="cover" transition={200} accessibilityLabel={`${song.movie} soundtrack artwork`} />
          )}
        </RoundReveal>
      )}
      <Scoreboard teams={state.teams} />
      <Button size="hero" label={roundsDone(state.settings.rounds, state.round) ? 'See results' : 'Next round'} fill onPress={() => dispatch({ type: 'NEXT_ROUND', seed: Math.random() })} />
      <Button size="lg" variant="secondary" label="End game" fill onPress={() => dispatch({ type: 'END_GAME' })} />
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
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: color.accent },
  radio: {
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    paddingBottom: space.xl,
    borderRadius: radius.xl,
    backgroundColor: radio.wood,
    borderWidth: 2,
    borderColor: '#4A2F1B',
  },
  dial: {
    alignSelf: 'stretch',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: radio.glass,
    borderWidth: 1,
    borderColor: radio.tick,
    gap: 6,
  },
  zones: { height: 18 },
  zone: { position: 'absolute', alignItems: 'center' },
  zoneText: { fontFamily: font.display, fontSize: 15, color: radio.glow },
  zoneGone: { color: radio.tick, textDecorationLine: 'line-through' },
  band: { height: 26, justifyContent: 'flex-end' },
  tick: { position: 'absolute', bottom: 0, width: 1.5, marginLeft: -0.75, backgroundColor: radio.tick },
  heardFill: { position: 'absolute', left: 0, bottom: 0, height: 4, borderRadius: 2, backgroundColor: radio.glow, opacity: 0.6 },
  needle: { position: 'absolute', top: -4, bottom: -2, width: 3, marginLeft: -1.5, borderRadius: 2, backgroundColor: radio.needle },
  dialScale: { height: 16 },
  scaleText: { position: 'absolute', marginLeft: -8, fontFamily: font.semibold, fontSize: 11, color: radio.tick },
  knob: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: radio.glow,
    borderWidth: 6,
    borderColor: '#C98B2E',
  },
  knobPressed: { transform: [{ scale: 0.96 }] },
  playNudge: { marginLeft: 6 },
  radioHint: { color: '#D8B98A', textAlign: 'center' },
  clue: { gap: 2, padding: space.lg, borderRadius: radius.lg, backgroundColor: color.surface },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  section: { gap: space.sm },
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
  artwork: { width: 160, height: 160, borderRadius: radius.md },
});
