import { router } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Lock, Pause, Play, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { DragList } from '@/components/game/drag-list';
import { ReadyCard } from '@/components/game/ready-card';
import { Results } from '@/components/game/results';
import { Scoreboard } from '@/components/game/scoreboard';
import { OptionRow, RoundsRow, SetupScreen } from '@/components/game/setup-screen';
import { TeamBadge } from '@/components/game/team-badge';
import { draftFromTeams, type TeamDraft } from '@/components/game/team-setup';
import { TurnTimer } from '@/components/game/turn-timer';
import { useEventToasts } from '@/components/game/use-event-toasts';
import { useExitGuard } from '@/components/game/use-exit-guard';
import { useTurnClock } from '@/components/game/use-turn-clock';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import {
  activeTeamIndex,
  createInitialState,
  movieById,
  PERFECT_BONUS,
  reducer,
  restore,
  roundOf,
  RUNG_POINTS,
  SIZE_OPTIONS,
  sortedByYear,
  SPREADS,
  TURN_OPTIONS,
  validate,
  VERSION,
  type Action,
  type Size,
  type Spread,
  type State,
  type TurnSeconds,
} from '@/games/release-ladder/engine';
import { usePersistentReducer } from '@/lib/persist';
import { roundsDone, roundTitle } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

const NAME = 'Release Ladder';

/** Release Ladder's own look: box-office ticket stubs. */
const ticket = { face: '#F3E6CC', ink: '#2B1D0E', stub: '#E2CFA8', perf: '#B9A27A' };

export default function ReleaseLadderScreen() {
  const [state, dispatch, hydrated] = usePersistentReducer('release-ladder', reducer, createInitialState, {
    version: VERSION,
    validate,
    restore,
  });
  useExitGuard(state, dispatch);
  useEventToasts(state.lastEvent, {
    perfect: (e) => [`Perfect ladder! +${String(e.points)}`, 'right'],
    locked: (e) => [`${String(e.hits)} in the right spot · +${String(e.points)}`, Number(e.hits) > 0 ? 'right' : 'wrong'],
    timeout: (e) => [`Time's up! ${String(e.hits)} in the right spot`, 'wrong'],
    'no-movies': () => ['Not enough dated movies to deal a ladder', 'wrong'],
  });

  if (!hydrated) return <Screen back title={NAME}>{null}</Screen>;
  if (state.phase === 'setup') return <Setup state={state} dispatch={dispatch} />;
  if (state.phase === 'finished') {
    const byId = new Map(state.teams.map((t) => [t.id, t]));
    return (
      <Screen back kicker="Final results" title={NAME}>
        <Results
          teams={state.teams}
          rows={state.history.map((r, i) => ({
            key: `${i}`,
            label: `Round ${r.round} · ${byId.get(r.teamId)?.name ?? ''}`,
            detail: r.perfect ? 'Perfect ladder' : `${r.correct.filter(Boolean).length} of ${r.order.length} rungs`,
            teamId: r.teamId,
            points: r.points,
          }))}
          onNewGame={() => dispatch({ type: 'NEW_GAME' })}
          onExit={() => router.dismissTo('/')}
        />
      </Screen>
    );
  }
  return <Turn key={state.turn} state={state} dispatch={dispatch} />;
}

function Setup({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const [draft, setDraft] = useState<TeamDraft>(() =>
    draftFromTeams(state.settings.mode, state.settings.mode === 'teams' ? state.teams.map((t) => t.name) : []),
  );
  const [size, setSize] = useState<Size>(state.settings.size);
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(state.settings.turnSeconds);
  const [spread, setSpread] = useState<Spread>(state.settings.spread);
  const [rounds, setRounds] = useState<number>(state.settings.rounds ?? 3);

  return (
    <SetupScreen
      name={NAME}
      blurb={`Which came first? Each team gets its own handful of Telugu movies to put in release order, oldest at the top. ${RUNG_POINTS} points for every movie in the right spot, +${PERFECT_BONUS} for a perfect ladder.`}
      draft={draft}
      onDraft={setDraft}
      onStart={() =>
        dispatch({
          type: 'START_GAME',
          mode: draft.mode,
          names: draft.names,
          size,
          turnSeconds,
          spread,
          rounds,
          seed: Math.random(),
        })
      }>
      <OptionRow
        label="Ladder size"
        value={size}
        onChange={setSize}
        options={SIZE_OPTIONS.map((n) => ({ value: n, label: `${n} movies` }))}
      />
      <OptionRow
        label="Turn length"
        value={turnSeconds}
        onChange={setTurnSeconds}
        options={TURN_OPTIONS.map((s) => ({ value: s, label: s === 0 ? 'Untimed' : `${s} s` }))}
      />
      <OptionRow
        label="Difficulty"
        value={spread}
        onChange={setSpread}
        options={(Object.keys(SPREADS) as Spread[]).map((k) => ({
          value: k,
          label: `${k[0].toUpperCase()}${k.slice(1)} · ${SPREADS[k]}+ yr`,
        }))}
      />
      <RoundsRow value={rounds} onChange={setRounds} presets={[1, 3, 5]} hint="Every team climbs one ladder a round." />
    </SetupScreen>
  );
}

function Turn({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const team = state.teams[activeTeamIndex(state)];
  const solo = state.settings.mode === 'solo';
  const round = roundOf(state);
  const untimed = state.settings.turnSeconds === 0;
  const now = useTurnClock(state.clock, {
    onTimeUp: (t) => dispatch({ type: 'TIME_UP', now: t }),
    onPause: (t) => dispatch({ type: 'PAUSE', now: t }),
  });

  const [dragging, setDragging] = useState(false);

  if (state.phase === 'roundOver' && state.result) return <Reveal state={state} dispatch={dispatch} />;

  if (state.clock.status === 'ready') {
    return (
      <Screen back kicker={solo ? 'Get ready' : 'Up next'} title={NAME}>
        <Scoreboard teams={state.teams} activeId={solo ? null : team.id} />
        <ReadyCard
          heading={roundTitle(round, state.settings.rounds)}
          team={team}
          solo={solo}
          hint={`${state.ladder.length} movies to put in release order, oldest at the top.`}
          seconds={untimed ? 0 : state.settings.turnSeconds}
          onStart={() => dispatch({ type: 'START_TURN', now: Date.now() })}
        />
      </Screen>
    );
  }

  const paused = state.clock.status === 'paused';

  return (
    <Screen
      back
      kicker={solo ? roundTitle(round, state.settings.rounds) : `${roundTitle(round, state.settings.rounds)} · ${team.name}`}
      scrollEnabled={!dragging}
      title={NAME}
      right={
        !untimed && (
          <IconButton
            label={paused ? 'Resume' : 'Pause'}
            onPress={() => dispatch({ type: paused ? 'RESUME' : 'PAUSE', now: Date.now() })}>
            {paused ? <Play size={20} color={color.text} /> : <Pause size={20} color={color.text} />}
          </IconButton>
        )
      }>
      <View style={styles.statusRow}>
        <T variant="body" tone="dim" style={styles.flex}>
          Oldest at the top. Drag the movies or use the arrows, then lock in.
        </T>
        {!untimed && <TurnTimer clock={state.clock} now={now} />}
      </View>

      {paused ? (
        <Animated.View entering={FadeIn} style={styles.paused}>
          <T variant="display">Paused</T>
          <Button label="Resume" size="lg" onPress={() => dispatch({ type: 'RESUME', now: Date.now() })} />
        </Animated.View>
      ) : (
        <View style={styles.ladder}>
          <T variant="label" tone="muted">
            Oldest
          </T>
          <DragList
            ids={state.ladder}
            gap={space.sm}
            onMove={(from, to) => dispatch({ type: 'MOVE', from, to })}
            onDragChange={setDragging}
            renderItem={(id, i, lifted) => {
              const movie = movieById(id);
              return (
                <View style={[styles.rung, lifted && styles.rungLifted]}>
                  <View style={styles.stub}>
                    <T style={styles.stubNum}>{i + 1}</T>
                  </View>
                  <View style={styles.rungBody}>
                    <T style={styles.rungTitle} numberOfLines={2}>
                      {movie?.title}
                    </T>
                    {!!movie?.lead && (
                      <T style={styles.rungMeta} numberOfLines={1}>
                        {movie.lead}
                      </T>
                    )}
                  </View>
                  <View style={styles.arrows}>
                    <IconButton
                      label={`Move ${movie?.title} up`}
                      disabled={i === 0}
                      onPress={() => dispatch({ type: 'MOVE', from: i, to: i - 1 })}>
                      <ChevronUp size={22} color={color.text} />
                    </IconButton>
                    <IconButton
                      label={`Move ${movie?.title} down`}
                      disabled={i === state.ladder.length - 1}
                      onPress={() => dispatch({ type: 'MOVE', from: i, to: i + 1 })}>
                      <ChevronDown size={22} color={color.text} />
                    </IconButton>
                  </View>
                </View>
              );
            }}
          />
          <T variant="label" tone="muted">
            Newest
          </T>
        </View>
      )}

      {!paused && (
        <Button
          size="hero"
          label="Lock it in"
          fill
          icon={<Lock size={20} color={color.accentInk} />}
          onPress={() => dispatch({ type: 'LOCK_IN' })}
        />
      )}
    </Screen>
  );
}

function Reveal({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const r = state.result!;
  const team = state.teams.find((t) => t.id === r.teamId)!;
  const solo = state.settings.mode === 'solo';
  const sorted = sortedByYear(r.order);
  const hits = r.correct.filter(Boolean).length;

  return (
    <Screen back kicker={roundTitle(r.round, state.settings.rounds)} title={NAME}>
      <View style={styles.revealHead}>
        {!solo && <TeamBadge team={team} size={44} />}
        <View style={styles.flex}>
          <T variant="label" style={{ color: r.perfect ? '#86EFAC' : color.textMuted }}>
            {r.perfect ? 'Perfect ladder!' : `${hits} of ${r.order.length} in the right spot`}
          </T>
          <T variant="display">+{r.points}</T>
        </View>
      </View>

      <View style={styles.ladder}>
        {r.order.map((id, i) => {
          const movie = movieById(id);
          const ok = r.correct[i];
          return (
            <Animated.View
              key={id}
              entering={FadeIn.delay(i * 90)}
              style={[styles.rung, { borderColor: ok ? color.right : color.lineStrong }]}>
              <View style={[styles.stub, styles.yearStub]}>
                <T style={styles.year}>{movie?.year}</T>
              </View>
              <View style={styles.rungBody}>
                <T style={styles.rungTitle} numberOfLines={2}>
                  {movie?.title}
                </T>
                {!ok && <T style={styles.rungMeta}>Belongs at #{sorted.indexOf(id) + 1}</T>}
              </View>
              <View
                accessibilityLabel={ok ? 'Right spot' : 'Wrong spot'}
                style={[styles.mark, { backgroundColor: ok ? color.right : color.wrong }]}>
                {ok ? <Check size={18} color="#fff" strokeWidth={3} /> : <X size={18} color="#fff" strokeWidth={3} />}
              </View>
            </Animated.View>
          );
        })}
      </View>

      <Scoreboard teams={state.teams} />
      <Button size="hero" label={roundsDone(state.settings.rounds, (state.turn + 1) / state.teams.length) ? 'See results' : 'Next ladder'} fill onPress={() => dispatch({ type: 'NEXT_TURN', seed: Math.random() })} />
      <Button size="lg" variant="secondary" label="End game" fill onPress={() => dispatch({ type: 'END_GAME' })} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  ladder: { gap: space.sm },
  rung: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 72,
    borderRadius: radius.md,
    backgroundColor: ticket.face,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  stub: {
    width: 52,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ticket.stub,
    borderRightWidth: 2,
    borderRightColor: ticket.perf,
    borderStyle: 'dashed',
  },
  yearStub: { width: 72 },
  stubNum: { fontFamily: font.display, fontSize: 26, color: ticket.ink },
  year: { fontFamily: font.bold, fontSize: 18, color: ticket.ink, fontVariant: ['tabular-nums'] },
  rungBody: { flex: 1, paddingHorizontal: space.md, paddingVertical: space.sm, gap: 2 },
  rungTitle: { fontFamily: font.display, fontSize: 19, lineHeight: 23, color: ticket.ink, textTransform: 'uppercase' },
  rungMeta: { fontFamily: font.body, fontSize: 12, color: '#5C4A33' },
  rungLifted: { borderColor: color.accent },
  arrows: { flexDirection: 'row', gap: 6, paddingRight: space.sm },
  mark: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginRight: space.md },
  revealHead: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  paused: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xxxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
  },
});
