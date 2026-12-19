import { router } from 'expo-router';
import { Check, Eye, Flag, Lightbulb, Pause, Play, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { ClueChips, CluePicker } from '@/components/game/clue-picker';
import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { Scoreboard } from '@/components/game/scoreboard';
import { OptionRow, RoundsRow, SetupScreen } from '@/components/game/setup-screen';
import { draftFromTeams, type TeamDraft } from '@/components/game/team-setup';
import { TurnTimer } from '@/components/game/turn-timer';
import { useEventToasts } from '@/components/game/use-event-toasts';
import { useExitGuard } from '@/components/game/use-exit-guard';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { useToast } from '@/components/ui/toast';
import {
  activeTeamIndex,
  CLUE_COST,
  createInitialState,
  reducer,
  restore,
  ROUND_OPTIONS,
  roundOf,
  titleById,
  TURN_OPTIONS,
  validate,
  VERSION,
  worth,
  type Action,
  type Rounds,
  type State,
  type Translated,
  type TurnSeconds,
} from '@/games/lost-in-translation/engine';
import { usePartyPlay } from '@/lib/party-play';
import { usePersistentReducer } from '@/lib/persist';
import { roundTitle } from '@/lib/rounds';
import { isGuessCorrect } from '@/lib/title-match';
import { color, font, radius, space, touch } from '@/theme/tokens';

const NAME = 'Lost in Translation';
/** A cinema screen with a yellow subtitle line. */
const cinema = { screen: '#050407', frame: '#2A2433', subtitle: '#FFE45C' };

export default function LostInTranslationScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('lost-in-translation', reducer, createInitialState, { version: VERSION, validate, restore });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    right: (e) => [`+${String(e.points)} to ${String(e.teamName)}`, 'right'],
    missed: () => ['No points this time', 'wrong'],
    'time-up-judge': () => ["Time's up! Did they say it?", 'wrong'],
    'movies-recycled': () => ['All titles played. Reshuffling the list'],
    'no-titles': () => ['No titles available', 'wrong'],
  });

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} />;
  if (state.phase === 'finished') {
    const rows = state.history.map((r, i) => ({
      key: `${i}`,
      label: `${r.round}. ${titleById(r.itemId)?.title ?? ''}`,
      detail: `“${titleById(r.itemId)?.translation ?? ''}” · ${r.correct ? 'Got it' : 'Missed'}`,
      teamId: r.teamId,
      points: r.points,
    }));
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results teams={state.teams} rows={rows} onNewGame={() => dispatch({ type: 'NEW_GAME' })} onExit={() => router.dismissTo('/')} />
      </Screen>
    );
  }
  return <PlayView key={`${state.turn}-${state.itemId}`} state={state} dispatch={dispatch} />;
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
      blurb={`A Telugu movie title, translated word for word into English. Say the Telugu title out loud before time runs out. The host reveals it and taps whether you got it. It's worth 100; each clue (year, starring, director, music) costs ${CLUE_COST}. Translations come from Wikipedia.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() => dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, rounds, turnSeconds, seed: Math.random() })}>
      <RoundsRow
        label={draft.mode === 'solo' ? 'Titles' : 'Titles per team'}
        value={rounds}
        onChange={setRounds}
        presets={ROUND_OPTIONS}
        hint="Every team gets one title a round."
      />
      <OptionRow label="Turn timer" value={turnSeconds} onChange={setTurnSeconds} options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))} />
    </SetupScreen>
  );
}

/** The translation as a film subtitle; the Telugu title fades in above it on reveal. */
function CinemaScreen({ item, revealed, typed }: { item: Translated; revealed: boolean; typed: boolean }) {
  return (
    <View style={styles.frame}>
      <View style={styles.screen}>
        <View style={styles.answerArea}>
          {revealed ? (
            <Animated.View entering={ZoomIn.springify()} style={styles.center}>
              <T variant="label" tone="muted">
                The Telugu title
              </T>
              <T style={styles.answer}>{item.title}</T>
              <T variant="caption" tone="muted">
                {item.year}
              </T>
            </Animated.View>
          ) : (
            <T variant="caption" tone="muted" style={styles.centerText}>
              {typed ? 'Type the Telugu title' : 'Say the Telugu title out loud'}
            </T>
          )}
        </View>
        <T style={styles.subtitle} accessibilityLabel={`Translation: ${item.translation}`}>
          “{item.translation}”
        </T>
      </View>
    </View>
  );
}

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const item = titleById(state.itemId);
  const team = state.teams[activeTeamIndex(state)];
  const solo = state.settings.mode === 'solo';
  const round = roundOf(state);
  const [cluesOpen, setCluesOpen] = useState(false);
  // In a party nobody is there to judge, so each player types the title instead.
  const typed = usePartyPlay() != null;
  const [guess, setGuess] = useState('');
  const [wrong, setWrong] = useState<string[]>([]);
  const toast = useToast();

  // Party: time ran out before a right guess.
  useEffect(() => {
    if (typed && state.revealed) dispatch({ type: 'JUDGE', correct: false, seed: 0 });
  }, [typed, state.revealed, dispatch]);

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  if (!item) return null;
  const heading = roundTitle(round, state.settings.rounds);

  if (state.clock.status === 'ready' && !state.revealed) {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={NAME} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={heading}
          team={team}
          solo={solo}
          hint="A Telugu title in plain English. Shout the original."
          seconds={state.settings.turnSeconds}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused' && !state.revealed;
  const points = worth(state);
  const judge = (correct: boolean) => dispatch({ type: 'JUDGE', correct, seed: Math.random() });
  const submit = () => {
    const text = guess.trim();
    if (!text) return;
    setGuess('');
    if (isGuessCorrect(item, text)) {
      dispatch({ type: 'REVEAL' });
      dispatch({ type: 'JUDGE', correct: true, seed: 0 });
      return;
    }
    setWrong((w) => [text, ...w.filter((x) => x !== text)].slice(0, 8));
    toast(`Not "${text}". Keep guessing!`, 'wrong');
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen
        back
        kicker={solo ? heading : `${heading} · ${team.name}`}
        title={NAME}
        footer={
          typed &&
          !state.revealed && (
            <View style={styles.guessBar}>
              <TextInput
                value={guess}
                onChangeText={setGuess}
                onSubmitEditing={submit}
                placeholder="Type the Telugu title"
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
        }
        right={
          !state.revealed && (
            <IconButton label={paused ? 'Resume' : 'Pause'} onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
              {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
            </IconButton>
          )
        }>
        <View style={styles.statusRow}>
          <View style={styles.worth}>
            <T variant="label" tone="muted">
              Worth now
            </T>
            <T style={styles.worthNum}>{points}</T>
          </View>
          {!state.revealed && <TurnTimer clock={state.clock} now={now} />}
        </View>

        {paused ? (
          <Animated.View entering={FadeIn} style={styles.paused}>
            <T variant="display">Paused</T>
            <Button size="lg" label="Resume" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
          </Animated.View>
        ) : (
          <>
            <CinemaScreen item={item} revealed={state.revealed} typed={typed} />
            <ClueChips movie={item} shown={state.clues} />
            {state.revealed ? (
              <View style={styles.judge}>
                <T variant="bodyStrong" style={styles.centerText}>
                  {solo ? 'Did you say it?' : `Did ${team.name} say it?`}
                </T>
                <View style={styles.judgeRow}>
                  <Button size="lg" variant="secondary" label="Missed" icon={<X size={20} color={color.text} />} onPress={() => judge(false)} style={styles.flex} />
                  <Button size="lg" label={`Got it · +${points}`} icon={<Check size={20} color={color.bg} />} onPress={() => judge(true)} style={styles.flex} />
                </View>
              </View>
            ) : (
              <>
                {!typed && (
                  <Button size="hero" fill label="Reveal" icon={<Eye size={22} color={color.bg} />} onPress={() => dispatch({ type: 'REVEAL' })} />
                )}
                <Button
                  variant="secondary"
                  label={`Clue · −${CLUE_COST}`}
                  icon={<Lightbulb size={18} color={color.text} />}
                  onPress={() => setCluesOpen(true)}
                  disabled={state.clues.length >= 4}
                />
                {wrong.length > 0 && (
                  <T variant="caption" tone="muted" style={styles.centerText}>
                    Not {wrong.map((w) => `“${w}”`).join(', ')}
                  </T>
                )}
              </>
            )}
          </>
        )}
        <CluePicker
          open={cluesOpen}
          onClose={() => setCluesOpen(false)}
          movie={item}
          shown={state.clues}
          cost={CLUE_COST}
          onBuy={(clue) => dispatch({ type: 'BUY_CLUE', clue })}
        />
      </Screen>
    </KeyboardAvoider>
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
  guessBar: {
    flexDirection: 'row',
    gap: space.sm,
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
  flex: { flex: 1 },
  center: { alignItems: 'center', gap: space.xs },
  centerText: { textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  worth: { gap: 2 },
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: color.accent },
  frame: { padding: space.sm, borderRadius: radius.lg, backgroundColor: cinema.frame },
  screen: {
    minHeight: 260,
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: space.xxl,
    borderRadius: radius.md,
    backgroundColor: cinema.screen,
  },
  answerArea: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: space.lg },
  answer: { fontFamily: font.display, fontSize: 40, lineHeight: 46, color: color.text, textAlign: 'center', textTransform: 'uppercase' },
  subtitle: {
    fontFamily: font.bold,
    fontSize: 26,
    lineHeight: 34,
    color: cinema.subtitle,
    textAlign: 'center',
    textShadowColor: '#000',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 3,
  },
  judge: { gap: space.md },
  judgeRow: { flexDirection: 'row', gap: space.sm },
  paused: { alignItems: 'center', gap: space.md, paddingVertical: space.xxxl, borderRadius: radius.xl, backgroundColor: color.surface },
});
