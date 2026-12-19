/**
 * Release Ladder: put a handful of movies into release order, oldest at the top.
 * Turn pattern B: every team plays its own ladder each round, always in the same order.
 */
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { moviePool, type Movie } from '../../data';
import { pauseClock, readyClock, restoreClock, resumeClock, startClock, isTimeUp, type Clock } from '../../lib/clock';
import { award, emit, PHASES, type Phase } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { mulberry32, seedFrom, shuffle, shuffleChanged } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';

export const VERSION = 1;
export const SIZE_OPTIONS = [4, 5, 6] as const;
/** 0 = untimed. */
export const TURN_OPTIONS = [30, 60, 90, 0] as const;
export const SPREADS = { easy: 5, medium: 2, hard: 1 } as const;
export type Size = (typeof SIZE_OPTIONS)[number];
export type TurnSeconds = (typeof TURN_OPTIONS)[number];
export type Spread = keyof typeof SPREADS;

export const RUNG_POINTS = 10;
export const PERFECT_BONUS = 20;
const RECENT_LIMIT = 60;

export type Settings = { mode: Mode; size: Size; turnSeconds: TurnSeconds; spread: Spread; rounds: number };

export type LadderResult = {
  round: number;
  teamId: string;
  /** The ladder as locked in, and which rungs were right. */
  order: string[];
  correct: boolean[];
  points: number;
  perfect: boolean;
};

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  /** Turns played so far; the active team and round follow from it. */
  turn: number;
  ladder: string[];
  clock: Clock;
  recentIds: string[];
  result: LadderResult | null;
  history: LadderResult[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; size: Size; turnSeconds: TurnSeconds; spread: Spread; rounds?: number; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'MOVE'; from: number; to: number }
  | { type: 'LOCK_IN' }
  | { type: 'TIME_UP'; now: number }
  | { type: 'NEXT_TURN'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

/* ---------- pool ---------- */

const pool: Movie[] = moviePool.filter((m) => m.year != null && m.year >= 1930 && m.year <= 2100);
const byId = new Map(pool.map((m) => [m.id, m]));
export const movieById = (id: string) => byId.get(id) ?? null;
const yearOf = (id: string) => byId.get(id)?.year ?? 0;

export const activeTeamIndex = (s: State) => s.turn % Math.max(1, s.teams.length);
export const roundOf = (s: State) => Math.floor(s.turn / Math.max(1, s.teams.length)) + 1;

/** Oldest first. Deals never contain equal years, so this order is unique. */
export const sortedByYear = (ids: string[]) => [...ids].sort((a, b) => yearOf(a) - yearOf(b));

/**
 * Pick `size` movies whose years are all at least `spread` apart. Prefer movies not
 * played recently; if that fails allow recent ones; if that fails relax the spread to 1.
 */
export function dealLadder(size: number, spread: number, recent: readonly string[], random: number) {
  const rand = mulberry32(seedFrom(random));
  const order = shuffle(pool, rand);
  const pick = (gap: number, avoidRecent: boolean) => {
    const chosen: Movie[] = [];
    for (const m of order) {
      if (avoidRecent && recent.includes(m.id)) continue;
      if (chosen.every((c) => Math.abs((c.year ?? 0) - (m.year ?? 0)) >= gap)) chosen.push(m);
      if (chosen.length === size) return chosen;
    }
    return null;
  };
  const chosen = pick(spread, true) ?? pick(spread, false) ?? pick(1, false) ?? [];
  // Shuffle away from the sorted order, so a ladder is never dealt already solved.
  const sorted = sortedByYear(chosen.map((m) => m.id));
  return shuffleChanged(sorted, rand);
}

const turnMs = (s: Settings) => s.turnSeconds * 1000;

export function createInitialState(): State {
  const settings: Settings = { mode: 'teams', size: 5, turnSeconds: 60, spread: 'easy', rounds: 3 };
  return {
    version: VERSION,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []),
    turn: 0,
    ladder: [],
    clock: readyClock(turnMs(settings)),
    recentIds: [],
    result: null,
    history: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealTurn(state: State, seed: number, turn: number): State {
  const ladder = dealLadder(state.settings.size, SPREADS[state.settings.spread], state.recentIds, seed);
  return {
    ...state,
    phase: 'playing',
    turn,
    ladder,
    clock: readyClock(turnMs(state.settings)),
    recentIds: [...state.recentIds.filter((id) => !ladder.includes(id)), ...ladder].slice(-RECENT_LIMIT),
    result: null,
  };
}

export function scoreLadder(order: string[]) {
  const sorted = sortedByYear(order);
  const correct = order.map((id, i) => id === sorted[i]);
  const hits = correct.filter(Boolean).length;
  const perfect = hits === order.length && order.length > 0;
  return { correct, points: hits * RUNG_POINTS + (perfect ? PERFECT_BONUS : 0), perfect };
}

function lockIn(state: State, cause: 'locked' | 'timeout'): State {
  const team = state.teams[activeTeamIndex(state)];
  const { correct, points, perfect } = scoreLadder(state.ladder);
  const result: LadderResult = { round: roundOf(state), teamId: team.id, order: state.ladder, correct, points, perfect };
  const next: State = {
    ...state,
    phase: 'roundOver',
    clock: { ...state.clock, status: 'paused', endsAt: null },
    teams: award(state.teams, team.id, points),
    result,
    history: [...state.history, result],
  };
  return emit(next, perfect ? 'perfect' : cause, { points, hits: correct.filter(Boolean).length });
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      const settings: Settings = {
        mode: action.mode,
        size: action.size,
        turnSeconds: action.turnSeconds,
        rounds: cleanRounds(action.rounds),
        spread: action.spread,
      };
      if (pool.length < action.size) return emit(state, 'no-movies');
      return dealTurn({ ...state, settings, teams: makeTeams(action.mode, action.names), history: [] }, action.seed, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'MOVE': {
      const { from, to } = action;
      const n = state.ladder.length;
      if (state.phase !== 'playing' || state.clock.status !== 'running') return state;
      if (from === to || from < 0 || to < 0 || from >= n || to >= n) return state;
      const ladder = [...state.ladder];
      const [item] = ladder.splice(from, 1);
      ladder.splice(to, 0, item);
      return { ...state, ladder };
    }

    case 'LOCK_IN':
      if (state.phase !== 'playing' || state.clock.status !== 'running') return state;
      return lockIn(state, 'locked');

    case 'TIME_UP':
      if (state.phase !== 'playing' || !isTimeUp(state.clock, action.now)) return state;
      return lockIn(state, 'timeout');

    case 'NEXT_TURN':
      if (state.phase !== 'roundOver') return state;
      if (roundsDone(state.settings.rounds, (state.turn + 1) / state.teams.length)) return { ...state, phase: 'finished' };
      return dealTurn(state, action.seed, state.turn + 1);

    case 'END_GAME':
      if (state.phase !== 'playing' && state.phase !== 'roundOver') return state;
      return { ...state, phase: 'finished', clock: { ...state.clock, status: 'paused', endsAt: null } };

    case 'NEW_GAME':
      return {
        ...createInitialState(),
        settings: state.settings,
        teams: state.teams.map((t) => ({ ...t, score: 0 })),
        recentIds: state.recentIds,
        seq: state.seq,
      };
  }
}

export function validate(value: unknown): value is State {
  const s = value as State;
  if (!s || s.version !== VERSION || !PHASES.includes(s.phase) || !Array.isArray(s.teams) || !s.teams.length) return false;
  if (!Array.isArray(s.ladder) || !Array.isArray(s.history) || !Array.isArray(s.recentIds) || !s.clock) return false;
  if (s.phase === 'playing' || s.phase === 'roundOver') return s.ladder.length > 0 && s.ladder.every((id) => byId.has(id));
  return true;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
