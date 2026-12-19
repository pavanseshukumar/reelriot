/**
 * Jumble Rumble: a movie title broken into shuffled letter tiles.
 * Turn pattern A: a wrong submit or a timeout gives the next team ONE steal.
 */
import { moviePool, tileTitle, type Movie } from '../../data';
import {
  isTimeUp,
  isWithinTime,
  pauseClock,
  readyClock,
  remainingMs,
  restoreClock,
  resumeClock,
  startClock,
  type Clock,
} from '../../lib/clock';
import { canBuyClue, type ClueKey } from '../../lib/clues';
import { award, emit, nextIndex, PHASES, stealSeconds, type Outcome, type Phase, type RoundRecord } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { drawWithoutRepeat, mulberry32, seedFrom, shuffle, shuffleChanged } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';

export const VERSION = 1;
export const TURN_OPTIONS = [30, 45, 60, 90] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

export const MAX_HINTS = 4;
export const HINT_COST = 20;
export const MIN_BASE = 20;
/** Reveal-a-letter always leaves at least this many letters for the team. */
export const MIN_LEFT = 2;

/** rounds: how many before the game ends; 0 = endless. */
export type Settings = { mode: Mode; turnSeconds: TurnSeconds; rounds: number };
export type Tile = { id: number; ch: string };

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  round: number;
  startTeam: number;
  activeTeam: number;
  steal: boolean;
  movieId: string | null;
  /** The tile title with spaces, e.g. "ALA VAIKUNTHAPURRAMULOO". */
  answer: string;
  /** Every tile, in tray order. Tiles in a slot are hidden from the tray. */
  tiles: Tile[];
  /** One per letter of the answer: the tile id placed there, or null. */
  slots: (number | null)[];
  locked: boolean[];
  hints: number;
  clues: ClueKey[];
  clock: Clock;
  usedIds: string[];
  result: RoundRecord | null;
  history: RoundRecord[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; turnSeconds: TurnSeconds; rounds?: number; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'PLACE'; tileId: number }
  | { type: 'TYPE'; ch: string }
  | { type: 'REMOVE'; slot: number }
  | { type: 'BACKSPACE' }
  | { type: 'CLEAR' }
  | { type: 'SHUFFLE'; seed: number }
  | { type: 'REVEAL_LETTER' }
  | { type: 'BUY_CLUE'; clue: ClueKey }
  | { type: 'SUBMIT'; now: number }
  | { type: 'TIME_UP'; now: number }
  | { type: 'GIVE_UP' }
  | { type: 'NEXT_ROUND'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

/* ---------- pool ---------- */

const pool: Movie[] = moviePool.filter((m) => tileTitle(m.title) != null);
const poolIds = pool.map((m) => m.id);
const byId = new Map(pool.map((m) => [m.id, m]));

export const movieById = (id: string | null | undefined): Movie | null => (id ? (byId.get(id) ?? null) : null);
export const poolSize = () => pool.length;

/* ---------- helpers ---------- */

export const letters = (answer: string) => answer.replace(/ /g, '');
/** Word lengths, to group slots by word. */
export const wordLengths = (answer: string) => answer.split(' ').map((w) => w.length);

const turnMs = (s: Settings, steal: boolean) => (steal ? stealSeconds(s.turnSeconds) : s.turnSeconds) * 1000;

export function placedIds(state: State) {
  return new Set(state.slots.filter((x): x is number => x != null));
}

export function trayTiles(state: State) {
  const placed = placedIds(state);
  return state.tiles.filter((t) => !placed.has(t.id));
}

const tileCh = (state: State, id: number | null) => (id == null ? '' : (state.tiles.find((t) => t.id === id)?.ch ?? ''));

export const isFull = (state: State) => state.slots.every((x) => x != null);

export function basePoints(hints: number) {
  return Math.max(MIN_BASE, 100 - hints * HINT_COST);
}

/**
 * Base + seconds left. A steal's speed bonus is scaled to the full turn, so answering
 * instantly is still worth the whole turn's seconds, then everything is halved.
 */
export function currentPoints(state: State, now: number) {
  const secsLeft = Math.ceil(remainingMs(state.clock, now) / 1000);
  const base = basePoints(state.hints);
  if (!state.steal) return base + secsLeft;
  const bonus = Math.round((secsLeft / stealSeconds(state.settings.turnSeconds)) * state.settings.turnSeconds);
  return Math.round((base + bonus) * 0.5);
}

export function createInitialState(): State {
  const settings: Settings = { mode: 'teams', turnSeconds: 45, rounds: 5 };
  return {
    version: VERSION,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []),
    round: 0,
    startTeam: 0,
    activeTeam: 0,
    steal: false,
    movieId: null,
    answer: '',
    tiles: [],
    slots: [],
    locked: [],
    hints: 0,
    clues: [],
    clock: readyClock(turnMs(settings, false)),
    usedIds: [],
    result: null,
    history: [],
    seq: 0,
    lastEvent: null,
  };
}

function emptyBoard(state: State): Pick<State, 'slots' | 'locked' | 'hints' | 'clues'> {
  const n = letters(state.answer).length;
  return { slots: Array(n).fill(null), locked: Array(n).fill(false), hints: 0, clues: [] };
}

function dealRound(state: State, seed: number, round: number, startTeam: number): State {
  const draw = drawWithoutRepeat(poolIds, state.usedIds, seed, state.movieId);
  const movie = movieById(draw.id);
  const answer = movie ? (tileTitle(movie.title) ?? '') : '';
  const rand = mulberry32(seedFrom(seed));
  const chars = letters(answer).split('');
  const tiles = shuffleChanged(
    chars.map((ch, id) => ({ id, ch })),
    rand,
    (a, b) => a.ch === b.ch,
  );
  const next: State = {
    ...state,
    phase: 'playing',
    round,
    startTeam,
    activeTeam: startTeam,
    steal: false,
    movieId: draw.id,
    answer,
    tiles,
    ...emptyBoard({ ...state, answer }),
    clock: readyClock(turnMs(state.settings, false)),
    result: null,
  };
  return draw.recycled ? emit(next, 'movies-recycled') : next;
}

function finishRound(state: State, outcome: Outcome, points: number): State {
  const team = outcome === 'solved' ? state.teams[state.activeTeam] : null;
  const record: RoundRecord = {
    round: state.round,
    itemId: state.movieId ?? '',
    label: movieById(state.movieId)?.title ?? state.answer,
    outcome,
    teamId: team?.id ?? null,
    points,
    steal: state.steal,
  };
  return {
    ...state,
    phase: 'roundOver',
    clock: { ...state.clock, status: 'paused', endsAt: null },
    teams: award(state.teams, team?.id, points),
    result: record,
    history: [...state.history, record],
  };
}

/** Failed try (time up or wrong submit): the next team steals, or the round ends. */
function failTry(state: State, cause: 'timeout' | 'wrong'): State {
  if (state.settings.mode === 'teams' && !state.steal && state.teams.length > 1) {
    const activeTeam = nextIndex(state.activeTeam, state.teams.length);
    const next: State = {
      ...state,
      activeTeam,
      steal: true,
      ...emptyBoard(state), // the first team's letters and clues are hidden again
      clock: readyClock(turnMs(state.settings, true)),
    };
    return emit(next, `${cause}-steal`, { teamName: state.teams[activeTeam].name });
  }
  return emit(finishRound(state, 'unsolved', 0), cause);
}

const canEdit = (state: State) => state.phase === 'playing' && state.clock.status === 'running';

function placeTile(state: State, tileId: number): State {
  if (placedIds(state).has(tileId) || !state.tiles.some((t) => t.id === tileId)) return state;
  const i = state.slots.findIndex((x, j) => x == null && !state.locked[j]);
  if (i < 0) return state;
  const slots = [...state.slots];
  slots[i] = tileId;
  return { ...state, slots };
}

/* ---------- reducer ---------- */

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (poolIds.length === 0) return emit(state, 'no-movies');
      const settings: Settings = { mode: action.mode, turnSeconds: action.turnSeconds, rounds: cleanRounds(action.rounds) };
      return dealRound({ ...state, settings, teams: makeTeams(action.mode, action.names), history: [] }, action.seed, 1, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'PLACE':
      return canEdit(state) ? placeTile(state, action.tileId) : state;

    case 'TYPE': {
      if (!canEdit(state)) return state;
      const ch = action.ch.toUpperCase();
      const tile = trayTiles(state).find((t) => t.ch === ch);
      return tile ? placeTile(state, tile.id) : state;
    }

    case 'REMOVE': {
      if (!canEdit(state) || state.locked[action.slot] || state.slots[action.slot] == null) return state;
      const slots = [...state.slots];
      slots[action.slot] = null;
      return { ...state, slots };
    }

    case 'BACKSPACE': {
      if (!canEdit(state)) return state;
      for (let i = state.slots.length - 1; i >= 0; i--) {
        if (state.slots[i] != null && !state.locked[i]) {
          const slots = [...state.slots];
          slots[i] = null;
          return { ...state, slots };
        }
      }
      return state;
    }

    case 'CLEAR':
      if (!canEdit(state)) return state;
      return { ...state, slots: state.slots.map((x, i) => (state.locked[i] ? x : null)) };

    case 'SHUFFLE': {
      if (!canEdit(state)) return state;
      return { ...state, tiles: shuffle(state.tiles, mulberry32(seedFrom(action.seed))) };
    }

    case 'REVEAL_LETTER': {
      if (!canEdit(state) || state.hints >= MAX_HINTS) return state;
      const unlocked = state.locked.filter((l) => !l).length;
      if (unlocked - 1 < MIN_LEFT) return state;
      const i = state.locked.findIndex((l) => !l);
      const want = letters(state.answer)[i];
      const slots = [...state.slots];
      if (tileCh(state, slots[i]) !== want) {
        // Borrow a matching tile: from the tray first, else from another unlocked slot.
        const placed = placedIds(state);
        const fromTray = state.tiles.find((t) => t.ch === want && !placed.has(t.id));
        let tileId = fromTray?.id;
        if (tileId == null) {
          const j = slots.findIndex((id, k) => k !== i && !state.locked[k] && tileCh(state, id) === want);
          if (j < 0) return state;
          tileId = slots[j]!;
          slots[j] = null;
        }
        slots[i] = tileId; // whatever was in slot i goes back to the tray
      }
      const locked = [...state.locked];
      locked[i] = true;
      return emit({ ...state, slots, locked, hints: state.hints + 1 }, 'letter-revealed');
    }

    case 'BUY_CLUE': {
      if (!canEdit(state) || state.hints >= MAX_HINTS) return state;
      if (!canBuyClue(movieById(state.movieId), state.clues, action.clue)) return state;
      return { ...state, clues: [...state.clues, action.clue], hints: state.hints + 1 };
    }

    case 'SUBMIT': {
      if (state.phase !== 'playing' || !isFull(state) || !isWithinTime(state.clock, action.now)) return state;
      const typed = state.slots.map((id) => tileCh(state, id)).join('');
      if (typed === letters(state.answer)) {
        const points = currentPoints(state, Math.min(action.now, state.clock.endsAt ?? action.now));
        return emit(finishRound(state, 'solved', points), 'solved', {
          teamName: state.teams[state.activeTeam].name,
          points,
        });
      }
      return failTry(state, 'wrong');
    }

    case 'TIME_UP':
      if (state.phase !== 'playing' || !isTimeUp(state.clock, action.now)) return state;
      return failTry(state, 'timeout');

    case 'GIVE_UP':
      return state.phase === 'playing' ? emit(finishRound(state, 'revealed', 0), 'revealed') : state;

    case 'NEXT_ROUND':
      if (state.phase !== 'roundOver') return state;
      if (roundsDone(state.settings.rounds, state.round)) return { ...state, phase: 'finished' };
      return dealRound(state, action.seed, state.round + 1, nextIndex(state.startTeam, state.teams.length));

    case 'END_GAME':
      if (state.phase !== 'playing' && state.phase !== 'roundOver') return state;
      return { ...state, phase: 'finished', clock: { ...state.clock, status: 'paused', endsAt: null } };

    case 'NEW_GAME':
      return {
        ...createInitialState(),
        settings: state.settings,
        teams: state.teams.map((t) => ({ ...t, score: 0 })),
        usedIds: state.usedIds,
        movieId: state.movieId,
        seq: state.seq,
      };
  }
}

export function validate(value: unknown): value is State {
  const s = value as State;
  if (!s || s.version !== VERSION || !PHASES.includes(s.phase) || !Array.isArray(s.teams) || !s.teams.length) return false;
  if (!Array.isArray(s.usedIds) || !Array.isArray(s.history) || !Array.isArray(s.slots) || !s.clock) return false;
  if (s.phase === 'playing' || s.phase === 'roundOver') {
    return movieById(s.movieId) != null && s.slots.length === letters(s.answer).length;
  }
  return true;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
