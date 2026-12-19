import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ExternalLink, Eye, Flag, Music, Pause, Play } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { Scoreboard } from '@/components/game/scoreboard';
import { RoundsRow, SetupScreen } from '@/components/game/setup-screen';
import { TeamBadge } from '@/components/game/team-badge';
import { draftFromTeams, type TeamDraft } from '@/components/game/team-setup';
import { TurnTimer } from '@/components/game/turn-timer';
import { useEventToasts } from '@/components/game/use-event-toasts';
import { useExitGuard } from '@/components/game/use-exit-guard';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import type { Song } from '@/data';
import {
  activeTeamIndex,
  createInitialState,
  displayTitle,
  IDLE_SECONDS,
  isLetter,
  itunesFor,
  lettersIn,
  LIVES,
  movieGivesItAway,
  reducer,
  restore,
  ROUND_OPTIONS,
  roundOf,
  songById,
  validate,
  VERSION,
  worth,
  type Action,
  type Rounds,
  type State,
} from '@/games/guess-the-song/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Guess the Song';
const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

/** Action creators: the timestamp is taken when the action is sent. */
const callAction = (letter: string): Action => ({ type: 'CALL', letter, now: Date.now() });
const titleAction = (text: string): Action => ({ type: 'GUESS_TITLE', text, now: Date.now() });

/** Guess the Song's own look: a songbook page, ivory paper with a red margin. */
const book = { paper: '#F6F0E1', ink: '#231C14', rule: '#D9CDB4', margin: '#D9534F', dim: '#6B5E4B', hit: '#15803D', miss: '#B91C1C' };

export default function GuessTheSongScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('guess-the-song', reducer, createInitialState, {
    version: VERSION,
    validate,
    restore,
  });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    solved: (e) => [`Got it! +${String(e.points)}`, 'right'],
    miss: (e) => [`No ${String(e.letter)}. ${String(e.lives)} ${e.lives === 1 ? 'life' : 'lives'} left`, 'wrong'],
    'wrong-title': (e) => [`Not "${String(e.guess)}". ${String(e.lives)} ${e.lives === 1 ? 'life' : 'lives'} left`, 'wrong'],
    idle: (e) => [`Too slow! ${String(e.lives)} ${e.lives === 1 ? 'life' : 'lives'} left`, 'wrong'],
    'last-chance': () => ['Last chance: letters are locked. One title guess decides it', 'wrong'],
    failed: () => ['Out of lives', 'wrong'],
    'movies-recycled': () => ['All songs played. Reshuffling the list'],
    'no-songs': () => ['No songs available', 'wrong'],
  });

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} />;
  if (state.phase === 'finished') {
    const rows = state.history.map((r, i) => ({
      key: `${i}`,
      label: `${r.round}. ${songById(r.songId)?.title ?? ''}`,
      detail: r.solved ? (r.how === 'typed' ? 'Named it' : 'Every letter') : r.how === 'revealed' ? 'Revealed' : 'Out of lives',
      teamId: r.teamId,
      points: r.points,
    }));
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results teams={state.teams} rows={rows} onNewGame={() => dispatch({ type: 'NEW_GAME' })} onExit={() => router.dismissTo('/')} />
      </Screen>
    );
  }
  if (state.phase === 'roundOver') return <Reveal state={state} dispatch={dispatch} />;
  // Remount per song so the title box clears.
  return <PlayView key={`${state.turn}-${state.songId}`} state={state} dispatch={dispatch} />;
}

function Setup({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const [draft, setDraft] = useState<TeamDraft>(() =>
    draftFromTeams(state.settings.mode, state.settings.mode === 'teams' ? state.teams.map((t) => t.name) : []),
  );
  const [rounds, setRounds] = useState<Rounds>(state.settings.rounds ?? 3);
  return (
    <SetupScreen
      name={NAME}
      blurb={`Hangman for Telugu film songs. Every team gets its own hidden song title, with the movie, year and composer as clues. Call letters or type the whole title. It's worth 100, minus 10 for every letter called. ${LIVES} lives: a missed letter, a wrong title or ${IDLE_SECONDS} seconds without acting costs one. Lose them all and you get one last title guess.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() => dispatch({ type: 'START_GAME', mode: draft.mode, names: draft.names, rounds, seed: Math.random() })}>
      <RoundsRow
        label={draft.mode === 'solo' ? 'Songs' : 'Songs per team'}
        value={rounds}
        onChange={setRounds}
        presets={ROUND_OPTIONS}
        hint="Every team gets one song a round."
      />
    </SetupScreen>
  );
}

/** The title as blanks, one group per word; called letters fill in. */
function Blanks({ song, called, all }: { song: Song; called: string[]; all?: boolean }) {
  const shown = displayTitle(song.title);
  const words = shown.split(/\s+/).filter(Boolean);
  const size = shown.replace(/\s/g, '').length > 16 ? 24 : 30;
  return (
    <View style={styles.blankWrap} accessibilityLabel={all ? song.title : `${lettersIn(song.title).size} different letters to find`}>
      {words.map((w, i) => (
        <View key={i} style={styles.word}>
          {w.split('').map((ch, j) => {
            const letter = isLetter(ch);
            const open = !letter || all || called.includes(ch);
            return (
              <View key={j} style={[styles.slot, { width: size }, letter && styles.slotLine]}>
                <T style={[styles.slotText, { fontSize: size * 0.85 }, !letter && styles.punct]}>{open ? ch : ' '}</T>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Lives({ lives, lastChance }: { lives: number; lastChance: boolean }) {
  return (
    <View style={styles.lives} accessibilityLabel={lastChance ? 'Last chance' : `${lives} lives left`}>
      {Array.from({ length: LIVES }, (_, i) => (
        <Music key={i} size={22} color={i < lives ? color.accent : color.line} strokeWidth={2.5} />
      ))}
    </View>
  );
}

function PlayView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const song = songById(state.songId);
  const team = state.teams[activeTeamIndex(state)];
  const solo = state.settings.mode === 'solo';
  const round = roundOf(state);
  const [title, setTitle] = useState('');
  const [confirmReveal, setConfirmReveal] = useState(false);

  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t, clockId: state.clockId }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  if (!song) return null;
  const hidden = movieGivesItAway(song);
  const letters = lettersIn(song.title);
  const wordCount = song.title.trim().split(/\s+/).length;

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={NAME} right={<EndButton dispatch={dispatch} />}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={roundTitle(round, state.settings.rounds)}
          team={team}
          solo={solo}
          hint={`A song title of ${wordCount} ${wordCount === 1 ? 'word' : 'words'}. Act within ${IDLE_SECONDS} seconds each time, or lose a life.`}
          seconds={IDLE_SECONDS}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';
  const submit = () => {
    if (!title.trim()) return;
    dispatch(titleAction(title));
    setTitle('');
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen
        back
        kicker={`${roundTitle(round, state.settings.rounds)}${solo ? '' : ` · ${team.name}`}`}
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
                value={title}
                onChangeText={setTitle}
                onSubmitEditing={submit}
                placeholder={state.lastChance ? 'One guess: the full title' : 'Know it? Type the title'}
                placeholderTextColor={color.textMuted}
                autoCorrect={false}
                autoCapitalize="words"
                returnKeyType="send"
                accessibilityLabel="Type the song title"
                style={[styles.input, state.lastChance && styles.inputLast]}
              />
              <Button size="lg" label="Guess" onPress={submit} disabled={!title.trim()} />
            </View>
          )
        }>
        <View style={styles.statusRow}>
          <View>
            <T variant="label" tone="muted">
              Worth now
            </T>
            <T style={styles.worthNum}>{worth(state)}</T>
          </View>
          <Lives lives={state.lives} lastChance={state.lastChance} />
          <TurnTimer clock={state.clock} now={now} />
        </View>

        {paused ? (
          <Animated.View entering={FadeIn} style={styles.paused}>
            <T variant="display">Paused</T>
            <Button size="lg" label="Resume" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
          </Animated.View>
        ) : (
          <>
            <View style={styles.reveal}>
              <View style={[styles.page, styles.pageSmall]}>
                <View style={styles.margin} />
                <View style={styles.pageBody}>
                  <Blanks song={song} called={state.called} />
                </View>
              </View>
              <T variant="body" tone="dim" style={styles.center}>
                {hidden ? 'Movie hidden (it gives the title away)' : song.movie} · {song.year} · music {song.composer}
              </T>
            </View>

            {state.lastChance ? (
              <Animated.View entering={ZoomIn} style={styles.lastChance}>
                <T variant="bodyStrong" style={styles.center}>
                  Last chance. Letters are locked: type the full title. A miss ends the song.
                </T>
              </Animated.View>
            ) : (
              <View style={styles.keyboard} accessibilityLabel="Letter keyboard">
                {ROWS.map((row) => (
                  <View key={row} style={styles.keyRow}>
                    {row.split('').map((l) => {
                      const used = state.called.includes(l);
                      const hit = used && letters.has(l);
                      return (
                        <Pressable
                          key={l}
                          accessibilityRole="button"
                          accessibilityLabel={used ? `${l}, ${hit ? 'in the title' : 'not in the title'}` : `Call ${l}`}
                          disabled={used}
                          onPress={() => dispatch(callAction(l))}
                          style={({ pressed }) => [styles.key, used && (hit ? styles.keyHit : styles.keyMiss), pressed && styles.keyPressed]}>
                          <T style={[styles.keyText, used && !hit && styles.keyTextUsed]}>{l}</T>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            )}

            {state.wrongTitles.length > 0 && (
              <View style={styles.wrongList}>
                {state.wrongTitles.map((w) => (
                  <View key={w} style={styles.wrongChip}>
                    <T variant="caption" tone="dim" style={styles.strike}>
                      {w}
                    </T>
                  </View>
                ))}
              </View>
            )}
            <Button
              variant={confirmReveal ? 'danger' : 'ghost'}
              label={confirmReveal ? 'Tap again to reveal (scores 0)' : 'Reveal the song'}
              icon={<Eye size={18} color={confirmReveal ? color.text : color.textDim} />}
              onPress={() => (confirmReveal ? dispatch({ type: 'REVEAL' }) : setConfirmReveal(true))}
            />
          </>
        )}
      </Screen>
    </KeyboardAvoider>
  );
}

function Reveal({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const r = state.result;
  const song = songById(state.songId);
  const solo = state.settings.mode === 'solo';
  if (!r || !song) return null;
  const team = state.teams.find((t) => t.id === r.teamId);
  const itunes = itunesFor(song);
  const last = roundsDone(state.settings.rounds, (state.turn + 1) / state.teams.length);
  const nextTeam = state.teams[(state.turn + 1) % state.teams.length];
  const headline = r.solved ? (solo ? 'Got it!' : `${team?.name} got it!`) : r.how === 'revealed' ? 'Revealed' : 'Out of lives';
  return (
    <Screen back kicker={roundTitle(r.round, state.settings.rounds)} title={NAME}>
      <Animated.View entering={ZoomIn.springify()} style={styles.reveal}>
        <T variant="label" style={{ color: r.solved ? '#86EFAC' : color.textMuted }}>
          {headline}
        </T>
        {itunes?.artwork && (
          <Image source={itunes.artwork} style={styles.artwork} contentFit="cover" transition={200} accessibilityLabel={`${song.movie} soundtrack artwork`} />
        )}
        <View style={[styles.page, styles.pageSmall]}>
          <View style={styles.margin} />
          <View style={styles.pageBody}>
            <Blanks song={song} called={state.called} all />
          </View>
        </View>
        <T variant="body" tone="dim" style={styles.center}>
          {song.movie} · {song.year} · music {song.composer}
          {itunes?.singers.length ? ` · sung by ${itunes.singers.join(', ')}` : ''}
        </T>
        {itunes?.trackUrl && (
          <Button
            variant="ghost"
            label="Listen on iTunes"
            icon={<ExternalLink size={16} color={color.textDim} />}
            onPress={() => Linking.openURL(itunes.trackUrl!).catch(() => {})}
          />
        )}
        {r.solved && (
          <View style={styles.points}>
            {team && !solo && <TeamBadge team={team} />}
            <T style={styles.worthNum}>+{r.points}</T>
          </View>
        )}
      </Animated.View>
      <Scoreboard teams={state.teams} />
      <Button
        size="hero"
        fill
        label={last ? 'See results' : solo ? 'Next song' : `Next: ${nextTeam.name}`}
        onPress={() => dispatch({ type: 'NEXT', seed: Math.random() })}
      />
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
  worthNum: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: color.accent },
  lives: { flexDirection: 'row', gap: 6 },
  page: { flexDirection: 'row', borderRadius: radius.md, backgroundColor: book.paper, overflow: 'hidden' },
  pageSmall: { alignSelf: 'stretch' },
  margin: { width: 3, marginLeft: space.lg, backgroundColor: book.margin, opacity: 0.7 },
  pageBody: { flex: 1, paddingVertical: space.lg, paddingHorizontal: space.lg, gap: 4 },
  blankWrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.md, paddingVertical: space.xs },
  word: { flexDirection: 'row', gap: 4 },
  slot: { alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 },
  slotLine: { borderBottomWidth: 2.5, borderBottomColor: book.ink },
  slotText: { fontFamily: font.display, color: book.ink },
  punct: { color: book.dim },
  keyboard: { gap: 6 },
  keyRow: { flexDirection: 'row', justifyContent: 'center', gap: 5 },
  key: {
    flex: 1,
    maxWidth: 38,
    height: 48,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  keyHit: { backgroundColor: book.hit, borderColor: book.hit },
  keyMiss: { backgroundColor: 'transparent', borderColor: color.line },
  keyPressed: { transform: [{ scale: 0.94 }] },
  keyText: { fontFamily: font.bold, fontSize: 17, color: color.text },
  keyTextUsed: { color: color.textMuted },
  lastChance: { padding: space.lg, borderRadius: radius.lg, borderWidth: 1.5, borderColor: book.margin, backgroundColor: '#2A1214' },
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
  inputLast: { borderColor: book.margin },
  reveal: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.surfaceRaised,
  },
  artwork: { width: 140, height: 140, borderRadius: radius.md },
  points: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  paused: { alignItems: 'center', gap: space.md, paddingVertical: space.xxxl, borderRadius: radius.xl, backgroundColor: color.surface },
});
