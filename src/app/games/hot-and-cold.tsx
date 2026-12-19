import { router } from 'expo-router';
import { Clapperboard, Eye, Lightbulb, Music, Pause, Play, Search, User, Users } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { breakdownRows, RoundReveal } from '@/components/game/round-reveal';
import { Scoreboard } from '@/components/game/scoreboard';
import { OptionRow, RoundsRow, SetupScreen } from '@/components/game/setup-screen';
import { draftFromTeams, type TeamDraft } from '@/components/game/team-setup';
import { TurnTimer } from '@/components/game/turn-timer';
import { useEventToasts } from '@/components/game/use-event-toasts';
import { useExitGuard } from '@/components/game/use-exit-guard';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { T } from '@/components/ui/text';
import {
  bandOf,
  canBuyHint,
  createInitialState,
  GUESS_COST,
  HINT_COST,
  HINT_LABEL,
  HINT_ORDER,
  pot,
  reducer,
  restore,
  ROUND_OPTIONS,
  searchMovies,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type BoardEntry,
  type Chip,
  type ChipKind,
  type Rounds,
  type State,
  type TurnSeconds,
} from '@/games/hot-and-cold/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Hot & Cold';

/** Action creator: the timestamp is taken when the guess is sent. */
const guessAction = (movieId: string): Action => ({ type: 'GUESS', movieId, now: Date.now() });

/** Hot & Cold's own look: a thermal camera. Ice blue through amber to white-hot. */
const HEAT_STOPS: [number, [number, number, number]][] = [
  [0, [37, 99, 235]],
  [15, [6, 182, 212]],
  [30, [163, 230, 53]],
  [50, [250, 204, 21]],
  [70, [249, 115, 22]],
  [90, [239, 68, 68]],
  [100, [255, 245, 235]],
];

function heat(temp: number) {
  const t = Math.max(0, Math.min(100, temp));
  const i = HEAT_STOPS.findIndex(([at]) => at >= t);
  if (i <= 0) return `rgb(${HEAT_STOPS[0][1].join(',')})`;
  const [a, ca] = HEAT_STOPS[i - 1];
  const [b, cb] = HEAT_STOPS[i];
  const f = (t - a) / (b - a);
  return `rgb(${ca.map((c, k) => Math.round(c + (cb[k] - c) * f)).join(',')})`;
}

const thermal = { bg: '#07080F', panel: '#0D1020', line: '#1E2440', dim: '#8A93B8' };

export default function HotAndColdScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('hot-and-cold', reducer, createInitialState, {
    version: VERSION,
    validate,
    restore,
  });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    found: (e) => [`Found it! +${String(e.points)}`, 'right'],
    guessed: (e) => [`${String(e.title)}: ${String(e.temp)}° ${String(e.band)}`],
    already: (e) => [`${String(e.title)} is already on the board (${String(e.temp)}°). Pick another`],
    timeout: (e) => [`Time's up for ${String(e.teamName)}`, 'wrong'],
    'timeout-reveal': (e) => [`Time's up! It was ${String(e.title)}`, 'wrong'],
    hint: () => [`Hint bought: pot −${HINT_COST}`],
    'no-movies': () => ['No secret movies available', 'wrong'],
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
  // Remount per turn so the search box clears.
  return <PlayView key={`${state.round}-${state.clockId}`} state={state} dispatch={dispatch} />;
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
      blurb={`A secret Telugu movie is hiding. Take turns guessing any movie: each guess gets a temperature from what it shares with the secret (director, cast, music, genre, year). Everyone builds on the same board. The pot starts at 100, drops ${GUESS_COST} per guess and ${HINT_COST} per hint, and whoever names the secret takes it.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() =>
        dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, rounds, turnSeconds, seed: Math.random() })
      }>
      <RoundsRow
        label="Secrets"
        value={rounds}
        onChange={setRounds}
        presets={ROUND_OPTIONS}
        hint="One secret movie a round."
      />
      <OptionRow
        label="Turn timer"
        value={turnSeconds}
        onChange={setTurnSeconds}
        options={TURN_OPTIONS.map((s) => ({ value: s, label: `${s} s` }))}
      />
    </SetupScreen>
  );
}

/* ---------- board ---------- */

const CHIP_ICON: Partial<Record<ChipKind, typeof User>> = {
  director: Clapperboard,
  cast: Users,
  music: Music,
};

function ChipView({ chip }: { chip: Chip }) {
  const Icon = CHIP_ICON[chip.kind];
  return (
    <View style={[styles.chip, chip.kind === 'year' && styles.chipYear]}>
      {Icon && <Icon size={12} color={color.text} />}
      <T style={styles.chipText}>{chip.text}</T>
    </View>
  );
}

function BoardRow({ entry, latest, teamName }: { entry: BoardEntry; latest: boolean; teamName?: string }) {
  const c = heat(entry.temp);
  return (
    <Animated.View entering={latest ? FadeInDown.springify() : undefined} style={[styles.row, latest && styles.rowLatest]}>
      <View style={[styles.heat, { backgroundColor: c }]}>
        <T style={styles.heatNum}>{entry.temp}°</T>
      </View>
      <View style={styles.flex}>
        <View style={styles.rowHead}>
          <T variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
            {entry.title}
          </T>
          {entry.year != null && (
            <T variant="caption" tone="muted">
              {entry.year}
            </T>
          )}
        </View>
        <T style={[styles.band, { color: c }]}>
          {bandOf(entry.temp)}
          {teamName ? <T style={styles.by}>{`  ·  ${teamName}`}</T> : null}
        </T>
        {entry.chips.length > 0 && (
          <View style={styles.chips}>
            {entry.chips.map((chip, i) => (
              <ChipView key={i} chip={chip} />
            ))}
          </View>
        )}
      </View>
    </Animated.View>
  );
}

function Board({ state }: { state: State }) {
  if (!state.board.length) {
    return (
      <View style={styles.empty}>
        <T variant="body" tone="muted" style={styles.center}>
          The board is empty. Any Telugu movie makes a good first guess.
        </T>
      </View>
    );
  }
  const latest = state.board[state.board.length - 1];
  const sorted = [...state.board].sort((a, b) => b.temp - a.temp);
  const solo = state.settings.mode === 'solo';
  return (
    <View style={styles.board}>
      <View style={styles.boardHead}>
        <T variant="label" style={{ color: thermal.dim }}>
          Board · {state.board.length} {state.board.length === 1 ? 'guess' : 'guesses'}
        </T>
        <View style={styles.scale}>
          {[0, 25, 45, 70, 100].map((t) => (
            <View key={t} style={[styles.scaleStep, { backgroundColor: heat(t) }]} />
          ))}
        </View>
      </View>
      {sorted.map((e) => (
        <BoardRow
          key={e.movieId}
          entry={e}
          latest={e === latest}
          teamName={solo ? undefined : state.teams.find((t) => t.id === e.teamId)?.name}
        />
      ))}
    </View>
  );
}

function HintStrip({ state }: { state: State }) {
  if (!state.hints.length || !state.secret) return null;
  return (
    <View style={styles.hintStrip}>
      {state.hints.map((h) => (
        <View key={h} style={styles.hintPill}>
          <T style={styles.hintKey}>{HINT_LABEL[h]}</T>
          <T variant="bodyStrong">{state.secret!.hints[h]}</T>
        </View>
      ))}
    </View>
  );
}

function PotCard({ state }: { state: State }) {
  return (
    <View style={styles.pot}>
      <View>
        <T variant="label" style={{ color: thermal.dim }}>
          Pot
        </T>
        <T style={styles.potNum}>{pot(state)}</T>
      </View>
      <View style={styles.flex}>
        <HintStrip state={state} />
        {!state.hints.length && (
          <T variant="caption" tone="muted">
            −{GUESS_COST} per guess · −{HINT_COST} per hint · never below 20
          </T>
        )}
      </View>
    </View>
  );
}

/* ---------- play ---------- */

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const team = state.teams[state.activeTeam];
  const solo = state.settings.mode === 'solo';
  const [query, setQuery] = useState('');
  const [hintsOpen, setHintsOpen] = useState(false);
  const [confirmReveal, setConfirmReveal] = useState(false);

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t, clockId: state.clockId }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  const kicker = solo ? roundTitle(state.round, state.settings.rounds, 'Secret') : `Secret ${state.round} · ${team.name}`;

  if (state.clock.status === 'ready') {
    const hottest = [...state.board].sort((a, b) => b.temp - a.temp)[0];
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={NAME}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={roundTitle(state.round, state.settings.rounds, 'Secret')}
          team={team}
          solo={solo}
          hint={
            hottest
              ? `Hottest so far: ${hottest.title} at ${hottest.temp}°. ${state.board.length} on the board.`
              : 'A fresh secret. Nothing on the board yet.'
          }
          seconds={state.settings.turnSeconds}
          accent={heat(hottest?.temp ?? 0)}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
        <PotCard state={state} />
        <Board state={state} />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  const onBoard = new Map(state.board.map((e) => [e.movieId, e.temp]));
  const results = searchMovies(query);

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
        }>
        <View style={styles.statusRow}>
          <View style={styles.flex}>
            <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
          </View>
          <TurnTimer clock={state.clock} now={now} />
        </View>
        <PotCard state={state} />

        {paused ? (
          <Animated.View entering={FadeIn} style={styles.paused}>
            <T variant="display">Paused</T>
            <Button label="Resume" size="lg" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
          </Animated.View>
        ) : (
          <View style={styles.searchWrap}>
            <View style={styles.searchBox}>
              <Search size={18} color={thermal.dim} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                autoComplete="off"
                autoCapitalize="words"
                returnKeyType="search"
                onSubmitEditing={() => results[0] && dispatch(guessAction(results[0].id))}
                accessibilityLabel="Search for a movie to guess"
                placeholder="Guess any Telugu movie…"
                placeholderTextColor={color.textMuted}
                style={styles.input}
              />
            </View>
            {results.length > 0 && (
              <View style={styles.results}>
                {results.map((m, i) => {
                  const temp = onBoard.get(m.id);
                  return (
                    <Pressable
                      key={m.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Guess ${m.title}${m.year ? `, ${m.year}` : ''}`}
                      onPress={() => {
                        setQuery('');
                        dispatch(guessAction(m.id));
                      }}
                      style={({ pressed }) => [styles.result, i > 0 && styles.resultRule, pressed && styles.resultPressed]}>
                      <T variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
                        {m.title}
                      </T>
                      <T variant="caption" tone="muted">
                        {m.year ?? ''}
                      </T>
                      <View style={styles.flex} />
                      {temp != null && <T style={[styles.onBoard, { color: heat(temp) }]}>on board · {temp}°</T>}
                    </Pressable>
                  );
                })}
              </View>
            )}
            {query.trim().length > 1 && results.length === 0 && (
              <T variant="caption" tone="muted" style={styles.center}>
                No match. Try another spelling.
              </T>
            )}
            <View style={styles.actions}>
              <Button
                variant="secondary"
                label="Hint"
                icon={<Lightbulb size={18} color={color.text} />}
                disabled={!HINT_ORDER.some((h) => canBuyHint(state, h))}
                onPress={() => setHintsOpen(true)}
              />
              <Button
                variant={confirmReveal ? 'danger' : 'ghost'}
                label={confirmReveal ? 'Tap again to reveal' : 'Reveal'}
                icon={<Eye size={18} color={confirmReveal ? color.text : color.textDim} />}
                onPress={() => (confirmReveal ? dispatch({ type: 'REVEAL' }) : setConfirmReveal(true))}
              />
            </View>
            <T variant="caption" tone="muted" style={styles.center}>
              A miss lands on the board and the next team goes straight away.
            </T>
          </View>
        )}

        <Board state={state} />

        <Sheet open={hintsOpen} onClose={() => setHintsOpen(false)} title={`Buy a hint · pot −${HINT_COST}`}>
          {HINT_ORDER.map((h) => {
            const bought = state.hints.includes(h);
            const available = state.secret?.hints[h] != null;
            return (
              <Button
                key={h}
                variant={bought ? 'ghost' : 'secondary'}
                size="lg"
                fill
                label={bought ? `${HINT_LABEL[h]}: ${state.secret?.hints[h]}` : available ? HINT_LABEL[h] : `${HINT_LABEL[h]} (unknown)`}
                disabled={!canBuyHint(state, h)}
                onPress={() => {
                  dispatch({ type: 'BUY_HINT', hint: h });
                  setHintsOpen(false);
                }}
              />
            );
          })}
        </Sheet>
      </Screen>
    </KeyboardAvoider>
  );
}

function RoundOver({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const result = state.history[state.history.length - 1];
  const secret = state.secret!;
  const last = roundsDone(state.settings.rounds, state.round);
  const detail = [
    secret.year,
    secret.hints.star,
    secret.hints.director && `dir. ${secret.hints.director}`,
    secret.hints.music && `music ${secret.hints.music}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Screen back kicker={roundTitle(state.round, state.settings.rounds, 'Secret')} title={NAME}>
      {result && (
        <RoundReveal result={result} teams={state.teams} solo={state.settings.mode === 'solo'} answer={secret.title} detail={detail}>
          <T variant="caption" tone="muted">
            after {state.board.length} {state.board.length === 1 ? 'guess' : 'guesses'}
          </T>
        </RoundReveal>
      )}
      <Scoreboard teams={state.teams} />
      <Button
        size="hero"
        fill
        label={last ? 'See results' : 'Next secret'}
        onPress={() => dispatch({ type: 'NEXT_ROUND', seed: Math.random() })}
      />
      {!last && <Button size="lg" variant="secondary" fill label="End game" onPress={() => dispatch({ type: 'END_GAME' })} />}
      <Board state={state} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  center: { textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: thermal.panel,
    borderWidth: 1,
    borderColor: thermal.line,
  },
  potNum: { fontFamily: font.display, fontSize: 40, lineHeight: 46, color: color.accent },
  hintStrip: { gap: space.xs },
  hintPill: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  hintKey: { fontFamily: font.semibold, fontSize: 12, color: thermal.dim, textTransform: 'uppercase', letterSpacing: 0.6 },
  searchWrap: { gap: space.md },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 56,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.surface,
    paddingHorizontal: space.lg,
  },
  input: { flex: 1, height: '100%', color: color.text, fontFamily: font.semibold, fontSize: 17 },
  results: { borderRadius: radius.lg, backgroundColor: color.surfaceRaised, overflow: 'hidden' },
  result: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.lg },
  resultRule: { borderTopWidth: 1, borderTopColor: color.line },
  resultPressed: { backgroundColor: color.surface },
  onBoard: { fontFamily: font.semibold, fontSize: 12 },
  actions: { flexDirection: 'row', gap: space.sm, justifyContent: 'center' },
  board: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: thermal.bg,
    borderWidth: 1,
    borderColor: thermal.line,
  },
  boardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xs },
  scale: { flexDirection: 'row', borderRadius: 3, overflow: 'hidden' },
  scaleStep: { width: 14, height: 6 },
  empty: { padding: space.xl, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: thermal.line },
  row: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: thermal.panel,
  },
  rowLatest: { borderWidth: 1, borderColor: color.accent },
  heat: { width: 56, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', minHeight: 56 },
  heatNum: { fontFamily: font.display, fontSize: 22, color: '#0B0B10' },
  rowHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  band: { fontFamily: font.bold, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8 },
  by: { fontFamily: font.body, fontSize: 12, color: thermal.dim, textTransform: 'none', letterSpacing: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: thermal.line,
  },
  chipYear: { backgroundColor: 'transparent', borderWidth: 1, borderColor: thermal.line },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: color.text },
  paused: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xxxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
  },
});
