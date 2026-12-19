import { router } from 'expo-router';
import { Flag, Lightbulb, Pause, Play, TextCursorInput } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ScrollView,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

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
import { tileTitle } from '@/data';
import { CLUE_ROWS, clueValue } from '@/lib/clues';
import {
  activeList,
  createInitialState,
  currentIndex,
  FIRST_CLEAR_BONUS,
  hiddenCount,
  lettersOf,
  movieById,
  reducer,
  restore,
  SIZE_OPTIONS,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type Entry,
  type Size,
  type State,
  type TurnSeconds,
} from '@/games/fill-the-film/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Fill the Film';

/** Action creator: the timestamp is taken when the guess is sent. */
const guessAction = (text: string): Action => ({ type: 'GUESS', text, now: Date.now() });

/** Fill the Film's own look: a newspaper's movie listings. */
const paper = { bg: '#EEE7D7', ink: '#1C1A17', rule: '#BDB39E', dim: '#5E574B', box: '#FBF8F0', pick: '#FFE7A3' };

export default function FillTheFilmScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('fill-the-film', reducer, createInitialState, {
    version: VERSION,
    validate,
    restore,
  });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    solved: (e) => [`Correct! +${String(e.points)}. Go again`, 'right'],
    'first-clear': (e) => [`${String(e.teamName)} cleared the list first! +${String(e.bonus)} bonus`, 'right'],
    wrong: (e) => [`Not "${String(e.guess)}". Turn passes`, 'wrong'],
    timeout: (e) => [`Time's up for ${String(e.teamName)}`, 'wrong'],
    'dealt-unchained': () => ["Couldn't build chains this time, so these lists aren't chained"],
    'new-round': (e) => [`Round ${String(e.round)}: fresh lists for everyone`, 'right'],
    'no-movies': () => ['Not enough movies to deal lists', 'wrong'],
  });

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} />;
  if (state.phase === 'finished') {
    const rows = [...(state.pastLists ?? []), ...state.lists].flatMap((l, li) =>
      l.entries
        .filter((e) => e.status === 'solved')
        .map((e, i) => ({
          key: `${li}-${l.teamId}-${i}`,
          label: movieById(e.movieId)?.title ?? '',
          detail: state.teams.find((t) => t.id === l.teamId)?.name ?? '',
          teamId: l.teamId,
          points: e.points,
        })),
    );
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results
          teams={state.teams}
          rows={rows}
          onNewGame={() => dispatch({ type: 'NEW_GAME' })}
          onExit={() => router.dismissTo('/')}
        />
      </Screen>
    );
  }
  // Remount per team, movie and clock start, so the typed letters and pick mode reset.
  const list = state.lists[state.activeTeam];
  const key = `${state.activeTeam}-${list ? currentIndex(list) : 0}-${state.clockId}`;
  return <Board key={key} state={state} dispatch={dispatch} />;
}

function Setup({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const [draft, setDraft] = useState<TeamDraft>(() =>
    draftFromTeams(state.settings.mode, state.settings.mode === 'teams' ? state.teams.map((t) => t.name) : []),
  );
  const [size, setSize] = useState<Size>(state.settings.size);
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(state.settings.turnSeconds);
  const [rounds, setRounds] = useState<number>(state.settings.rounds ?? 1);
  return (
    <SetupScreen
      name={NAME}
      blurb={`Every team gets its own list of Telugu movie blanks, chained so each title starts with the last letter of the one before. Guess right to go again; ask for a letter or a clue and the turn passes. 10 points per letter still hidden, and +${FIRST_CLEAR_BONUS} for the first team to clear its list.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() =>
        dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, size, turnSeconds, rounds, seed: Math.random() })
      }>
      <OptionRow
        label="List size"
        value={size}
        onChange={setSize}
        options={SIZE_OPTIONS.map((n) => ({ value: n, label: `${n} movies` }))}
      />
      <OptionRow
        label="Turn timer"
        value={turnSeconds}
        onChange={setTurnSeconds}
        options={TURN_OPTIONS.map((s) => ({ value: s, label: s === 0 ? 'Untimed' : `${s} s` }))}
      />
      <RoundsRow value={rounds} onChange={setRounds} presets={[1, 2, 3]} hint="Every team gets a fresh list each round." />
    </SetupScreen>
  );
}

/** Space between boxes inside a word. */
const BOX_GAP = 3;
/** Boxes never shrink below this; a word that still doesn't fit wraps onto a second line. */
const MIN_BOX = 14;

/**
 * Letter boxes for one title, grouped by word. `size` is the largest box; boxes shrink so the
 * longest word still fits the width it is given.
 */
function Blanks({
  entry,
  size,
  typed = '',
  pick,
  cursor,
  count,
  onPick,
}: {
  entry: Entry;
  size: number;
  typed?: string;
  pick?: boolean;
  /** Mark the next box to type into (while the keyboard is up). */
  cursor?: boolean;
  /** Letters still to fill, shown as [n] after the title. */
  count?: number;
  onPick?: (i: number) => void;
}) {
  const title = movieById(entry.movieId)?.title ?? '';
  const chars = lettersOf(title);
  const words = (tileTitle(title) ?? '').split(' ').map((w) => w.length);
  // Typed letters fill the hidden boxes in order.
  const hiddenIdx = entry.revealed.map((r, i) => (r ? -1 : i)).filter((i) => i >= 0);
  const typedAt = new Map(hiddenIdx.map((i, k) => [i, typed[k] ?? '']));
  const cursorAt = cursor ? hiddenIdx[typed.length] : undefined;
  const groups = words.map((len, w) => {
    const start = words.slice(0, w).reduce((a, b) => a + b, 0);
    return Array.from({ length: len }, (_, k) => start + k);
  });

  const [width, setWidth] = useState(0);
  const longest = Math.max(1, ...words);
  const fit = width ? Math.floor((width - (longest - 1) * BOX_GAP) / longest) : size;
  const cell = Math.max(MIN_BOX, Math.min(size, fit));

  return (
    <View
      style={[styles.blankWrap, !width && styles.unmeasured]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {groups.map((group, g) => (
        <View key={g} style={styles.word}>
          {group.map((i) => {
            const shown = entry.revealed[i];
            const pickable = pick && !shown;
            const box = (
              <View
                style={[
                  styles.box,
                  { width: cell, height: cell + 4 },
                  shown && styles.boxShown,
                  pickable && styles.boxPick,
                  i === cursorAt && styles.boxCursor,
                ]}>
                <T style={[styles.boxText, { fontSize: cell * 0.6 }, !shown && styles.boxTyped]}>
                  {shown ? chars[i] : typedAt.get(i)}
                </T>
              </View>
            );
            return pickable ? (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Reveal letter ${i + 1}`} onPress={() => onPick?.(i)}>
                {box}
              </Pressable>
            ) : (
              <View key={i}>{box}</View>
            );
          })}
        </View>
      ))}
      {count !== undefined && count > 0 && (
        <View style={[styles.countWrap, { height: cell + 4 }]}>
          <T style={styles.count}>[{count}]</T>
        </View>
      )}
    </View>
  );
}

function Board({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const team = state.teams[state.activeTeam];
  const list = activeList(state);
  const idx = currentIndex(list);
  const entry = list.entries[idx];
  const solo = state.settings.mode === 'solo';
  const untimed = state.settings.turnSeconds === 0;
  const [typed, setTyped] = useState('');
  const [picking, setPicking] = useState(false);
  const [cluesOpen, setCluesOpen] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // where the current title sits in the page: the paper's offset plus the listing's offset in it
  const paperY = useRef(0);
  const listingY = useRef(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardOpen(true);
      // keep the title being typed in view above the keyboard
      scrollRef.current?.scrollTo({ y: Math.max(0, paperY.current + listingY.current - space.md), animated: true });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t, clockId: state.clockId }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  const left = list.entries.filter((e) => e.status === 'open').length;

  if (state.clock.status === 'ready' && !state.shown) {
    return (
      <Screen back kicker={`${roundTitle(state.round ?? 1, state.settings.rounds)} · ${solo ? 'Get ready' : 'Up next'}`} title={NAME}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={`${left} ${left === 1 ? 'movie' : 'movies'} left on the list`}
          team={team}
          solo={solo}
          hint={`Next up: ${entry ? lettersOf(movieById(entry.movieId)?.title ?? '').length : 0} letters, starting with "${entry ? lettersOf(movieById(entry.movieId)?.title ?? '')[0] : ''}".`}
          seconds={state.settings.turnSeconds}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused' && !state.shown;
  const hidden = entry ? hiddenCount(entry) : 0;
  const movie = movieById(entry?.movieId);
  const nextTeam = (() => {
    for (let k = 1; k <= state.teams.length; k++) {
      const j = (state.activeTeam + k) % state.teams.length;
      if (!state.lists[j].done) return state.teams[j];
    }
    return null;
  })();
  const submit = () => {
    if (!entry || typed.length !== hidden) return;
    // Compose the full title: revealed letters plus the typed ones in the blanks.
    const chars = lettersOf(movie?.title ?? '').split('');
    const hiddenIdx = entry.revealed.map((r, i) => (r ? -1 : i)).filter((i) => i >= 0);
    hiddenIdx.forEach((i, k) => (chars[i] = typed[k]));
    dispatch(guessAction(chars.join('')));
  };
  /** Tapping the blanks brings the keyboard up, even if Android's back key hid it without a blur. */
  const startTyping = () => {
    const input = inputRef.current;
    if (!input || keyboardOpen) return;
    if (input.isFocused()) {
      input.blur();
      setTimeout(() => input.focus(), 50);
    } else input.focus();
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen
        back
        kicker={solo ? `${left} left` : `${team.name} · ${left} left`}
        title={NAME}
        scrollRef={scrollRef}
        footer={
          !paused &&
          !state.shown &&
          entry && (
            // pinned under the page, so the keyboard lifts it without scrolling the listings
            <View style={styles.guessBar}>
              {/* the keyboard types into this invisible field; the letters show up in the blanks */}
              <TextInput
                ref={inputRef}
                value={typed}
                onChangeText={(t) => setTyped(t.toUpperCase().replace(/[^A-Z]/g, '').slice(0, hidden))}
                onSubmitEditing={submit}
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
                keyboardType={Platform.OS === 'android' ? 'visible-password' : 'default'}
                returnKeyType="send"
                blurOnSubmit={false}
                caretHidden
                contextMenuHidden
                accessibilityLabel={`Type the ${hidden} missing letters`}
                style={styles.hiddenInput}
              />
              <Button size="lg" fill label="Guess" disabled={typed.length !== hidden} onPress={submit} />
            </View>
          )
        }
        right={
          !untimed &&
          !state.shown && (
            <IconButton
              label={paused ? 'Resume' : 'Pause'}
              onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
              {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
            </IconButton>
          )
        }>
        <View style={styles.statusRow}>
          <View style={styles.flex}>
            <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
          </View>
          {!untimed && !state.shown && <TurnTimer clock={state.clock} now={now} />}
        </View>

        {paused ? (
          <Animated.View entering={FadeIn} style={styles.paused}>
            <T variant="display">Paused</T>
            <Button label="Resume" size="lg" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
          </Animated.View>
        ) : (
          <View style={styles.paper} onLayout={(e) => (paperY.current = e.nativeEvent.layout.y)}>
            <T style={styles.masthead}>Today&apos;s listings</T>
            <View style={styles.rule} />
            {list.entries.map((e, i) => {
              const isCurrent = i === idx;
              const title = movieById(e.movieId)?.title ?? '';
              return (
                <View
                  key={e.movieId}
                  style={[styles.listing, i > 0 && styles.listingRule]}
                  onLayout={isCurrent ? (ev) => (listingY.current = ev.nativeEvent.layout.y) : undefined}>
                  <T style={styles.listingNum}>{i + 1}</T>
                  <View style={styles.flex}>
                    {e.status === 'solved' ? (
                      <View style={styles.solvedRow}>
                        <T style={styles.solvedTitle}>{title}</T>
                        <T style={styles.solvedPts}>+{e.points}</T>
                      </View>
                    ) : e.status === 'gaveUp' ? (
                      <T style={[styles.solvedTitle, styles.gaveUp]}>{title}</T>
                    ) : isCurrent ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Current title, ${hidden} letters missing. Tap to type`}
                        disabled={picking || !!state.shown}
                        onPress={startTyping}>
                        <Blanks
                          entry={e}
                          size={30}
                          typed={typed}
                          pick={picking}
                          cursor={keyboardOpen && !picking}
                          count={hidden - typed.length}
                          onPick={(k) => {
                            dispatch({ type: 'REVEAL_LETTER', index: k });
                            setPicking(false);
                          }}
                        />
                      </Pressable>
                    ) : (
                      <View style={styles.future}>
                        <Blanks entry={e} size={18} />
                      </View>
                    )}
                    {isCurrent && !keyboardOpen && !picking && !state.shown && (
                      <T style={styles.tapHint}>Tap the blanks to type</T>
                    )}
                    {isCurrent && e.wrong.length > 0 && (
                      <T style={styles.tried}>Tried: {e.wrong.join(', ')}</T>
                    )}
                    {isCurrent && <ClueChipsOnPaper entry={e} />}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {state.shown ? (
          <Animated.View entering={FadeIn} style={styles.shownCard}>
            <T variant="label" tone="accent">
              {state.shown.kind === 'letter' ? 'Letter revealed' : state.shown.kind === 'clue' ? 'Clue bought' : 'Gave up'}
            </T>
            <T variant="display" style={styles.center}>
              {state.shown.kind === 'letter'
                ? lettersOf(movie?.title ?? '')[state.shown.index]
                : state.shown.kind === 'clue'
                  ? `${CLUE_ROWS.find((r) => r.key === (state.shown as { clue: string }).clue)?.label}: ${clueValue(movie, state.shown.clue)}`
                  : movieById(state.shown.movieId)?.title}
            </T>
            <Button
              size="hero"
              fill
              label={solo || !nextTeam || nextTeam.id === team.id ? 'Continue' : `Continue · ${nextTeam.name}`}
              onPress={() => dispatch({ type: 'CONTINUE', now: Date.now() })}
            />
          </Animated.View>
        ) : (
          !paused &&
          entry && (
            <>
              {picking ? (
                <View style={styles.pickHint}>
                  <T variant="bodyStrong" tone="accent">
                    Tap a blank to reveal it
                  </T>
                  <Button variant="ghost" label="Cancel" onPress={() => setPicking(false)} />
                </View>
              ) : (
                <View style={styles.actions}>
                  <Button
                    variant="secondary"
                    label="Ask for a letter"
                    icon={<TextCursorInput size={18} color={color.text} />}
                    disabled={hidden < 2}
                    onPress={() => setPicking(true)}
                  />
                  <Button
                    variant="secondary"
                    label="Clue"
                    icon={<Lightbulb size={18} color={color.text} />}
                    onPress={() => setCluesOpen(true)}
                  />
                  <Button
                    variant="ghost"
                    label="Give up"
                    icon={<Flag size={18} color={color.textDim} />}
                    onPress={() => dispatch({ type: 'GIVE_UP' })}
                  />
                </View>
              )}
              <T variant="caption" tone="muted" style={styles.center}>
                A right guess keeps your turn. A letter, clue, give-up or wrong guess passes it.
              </T>
            </>
          )
        )}
        <CluePicker
          open={cluesOpen}
          onClose={() => setCluesOpen(false)}
          movie={movie}
          shown={entry?.clues ?? []}
          cost={0}
          onBuy={(clue) => dispatch({ type: 'BUY_CLUE', clue })}
        />
      </Screen>
    </KeyboardAvoider>
  );
}

function ClueChipsOnPaper({ entry }: { entry: Entry }) {
  if (!entry.clues.length) return null;
  return (
    <View style={styles.clues}>
      <ClueChips movie={movieById(entry.movieId)} shown={entry.clues} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  paper: { backgroundColor: paper.bg, borderRadius: radius.md, padding: space.lg, gap: space.sm },
  masthead: { fontFamily: font.display, fontSize: 24, color: paper.ink, textTransform: 'uppercase', letterSpacing: 1 },
  rule: { height: 3, backgroundColor: paper.ink, marginBottom: space.xs },
  listing: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  listingRule: { borderTopWidth: 1, borderTopColor: paper.rule },
  listingNum: { fontFamily: font.bold, fontSize: 14, color: paper.dim, width: 20, paddingTop: 4 },
  solvedRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  solvedTitle: { fontFamily: font.display, fontSize: 20, color: paper.ink, textTransform: 'uppercase' },
  solvedPts: { fontFamily: font.bold, fontSize: 14, color: '#166534' },
  gaveUp: { color: paper.dim, textDecorationLine: 'line-through' },
  future: { opacity: 0.55 },
  tried: { fontFamily: font.body, fontSize: 12, color: paper.dim, marginTop: space.xs },
  clues: { marginTop: space.sm },
  blankWrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.sm },
  word: { flexDirection: 'row', flexWrap: 'wrap', gap: BOX_GAP },
  unmeasured: { opacity: 0 },
  box: {
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: paper.ink,
    backgroundColor: paper.box,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxShown: { backgroundColor: '#E4DAC2' },
  boxPick: { backgroundColor: paper.pick, borderColor: '#9A6B00' },
  countWrap: { justifyContent: 'center' },
  count: { fontFamily: font.bold, fontSize: 15, color: paper.dim, fontVariant: ['tabular-nums'] },
  boxCursor: { borderColor: '#1D4ED8', borderWidth: 2.5, backgroundColor: '#FFFFFF' },
  tapHint: { fontFamily: font.semibold, fontSize: 12, color: '#1D4ED8', marginTop: space.xs },
  boxText: { fontFamily: font.display, color: paper.ink },
  boxTyped: { color: '#1D4ED8' },
  guessBar: {
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    borderTopWidth: 1,
    borderTopColor: color.line,
    backgroundColor: color.bg,
  },
  // off-screen in effect: tiny and transparent, but still focusable so it can hold the keyboard
  hiddenInput: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  pickHint: { alignItems: 'center', gap: space.xs },
  shownCard: {
    alignItems: 'center',
    gap: space.md,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  paused: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xxxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
  },
});
