/**
 * Poster Puzzle (spec §3.2): a movie poster cut into a 4×5 grid of swapped,
 * blurred tiles. Halfway through the first team's turn half the tiles snap back
 * and the blur eases. Guess early for 100, after the change for 50.
 * Turn pattern A: if the starting team runs out of time, the next team gets one
 * steal on the sharpest stage at half time and half points.
 */
import posterPool from '../../data/poster-pool.json';
import {
  elapsedFraction,
  isTimeUp,
  isWithinTime,
  pauseClock,
  readyClock,
  restoreClock,
  resumeClock,
  startClock,
  type Clock,
} from '../../lib/clock';
import { canBuyClue, type ClueKey } from '../../lib/clues';
import { award, emit, PHASES, stealSeconds, type Outcome, type Phase, type RoundRecord } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { drawWithoutRepeat, mulberry32, seedFrom, shuffle } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';
import { isExactTitle, isGuessCorrect, titleKey } from '../../lib/title-match';

export const VERSION = 1;
export const TURN_OPTIONS = [30, 45, 60] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

export const COLS = 4;
export const ROWS = 5;
export const TILES = COLS * ROWS;
export const STAGE_POINTS = [100, 50] as const;
/** Blur radius per stage, as a fraction of the poster's width. */
export const STAGE_BLUR = [0.014, 0.01] as const;
export const CLUE_COST = 15;
export const MIN_POINTS = 5;
const MAX_WRONG = 12;
const MIN_LINKS = 3;

export type Stage = 0 | 1;
/** rounds: how many before the game ends; 0 = endless. */
export type Settings = { mode: Mode; turnSeconds: TurnSeconds; rounds: number };

export type Poster = {
  id: string;
  title: string;
  year: number;
  aliases?: string[];
  links: number;
  lead?: string;
  director?: string;
  music?: string;
  poster: string;
  w: number;
  h: number;
};

const posters = (posterPool as { movies: Poster[] }).movies.filter((m) => m.links >= MIN_LINKS);
const byId = new Map(posters.map((m) => [m.id, m]));
const posterIds = posters.map((m) => m.id);
export const posterById = (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);
export const posterCount = posterIds.length;

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  round: number;
  startTeam: number;
  activeTeam: number;
  steal: boolean;
  posterId: string | null;
  clock: Clock;
  clues: ClueKey[];
  wrong: string[];
  usedIds: string[];
  /** Posters that failed to load: skipped for the rest of the session. */
  failedIds: string[];
  history: RoundRecord[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; turnSeconds: TurnSeconds; rounds?: number; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'GUESS'; text: string; now: number }
  | { type: 'BUY_CLUE'; clue: ClueKey }
  | { type: 'TIME_UP'; now: number }
  | { type: 'GIVE_UP' }
  /** Before the turn starts: the item failed to load, so deal another and skip it for the game. */
  | { type: 'SWAP_POSTER'; seed: number; failed: true }
  | { type: 'NEXT_ROUND'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

const turnMs = (s: Settings, steal: boolean) => (steal ? stealSeconds(s.turnSeconds) : s.turnSeconds) * 1000;

/* ---------- tiles ---------- */

/**
 * Which source tile shows at each grid position, per stage. Seeded on the poster id,
 * so the layout is the same on every render. Stage 0 has no tile in place;
 * stage 1 has half of them back in place and the rest still swapped.
 */
export function tileLayout(posterId: string, stage: Stage): number[] {
  const rand = mulberry32(seedFrom(hashId(posterId)));
  const all = Array.from({ length: TILES }, (_, i) => i);
  const stage0 = derange(all, rand);
  if (stage === 0) return stage0;
  const home = new Set(shuffle(all, rand).slice(0, TILES / 2));
  const rest = all.filter((i) => !home.has(i));
  const moved = derange(rest, rand);
  const out = [...all];
  rest.forEach((pos, k) => (out[pos] = moved[k]));
  return out;
}

function hashId(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) / 2 ** 32;
}

/** A shuffle where nothing stays where it was (items must be distinct, at least 2). */
function derange(items: number[], rand: () => number): number[] {
  for (let tries = 0; tries < 100; tries++) {
    const s = shuffle(items, rand);
    if (s.every((v, i) => v !== items[i])) return s;
  }
  // Rotation by one is always a derangement.
  return [...items.slice(1), items[0]];
}

/* ---------- stage and points ---------- */

/** The first team sees stage 0 until halfway; a steal is always on the sharpest stage. */
export function stageAt(state: Pick<State, 'steal' | 'clock'>, now: number): Stage {
  if (state.steal) return 1;
  return elapsedFraction(state.clock, now) >= 0.5 ? 1 : 0;
}

/** max(5, [100, 50][stage] − 15 per clue); a steal runs 100 → 50 on its own clock, then halves. */
export function currentPoints(state: State, now: number) {
  const stage: Stage = elapsedFraction(state.clock, now) >= 0.5 ? 1 : 0;
  const base = STAGE_POINTS[stage] - state.clues.length * CLUE_COST;
  return Math.max(MIN_POINTS, state.steal ? Math.round(base / 2) : base);
}

/* ---------- state ---------- */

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
    posterId: null,
    clock: readyClock(turnMs(settings, false)),
    clues: [],
    wrong: [],
    usedIds: [],
    failedIds: [],
    history: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealRound(state: State, seed: number, round: number, startTeam: number): State {
  const ids = posterIds.filter((id) => !state.failedIds.includes(id));
  if (!ids.length) return emit({ ...state, phase: 'finished' }, 'no-posters');
  const draw = drawWithoutRepeat(ids, state.usedIds, seed, state.posterId);
  const next: State = {
    ...state,
    phase: 'playing',
    round,
    startTeam,
    activeTeam: startTeam,
    steal: false,
    posterId: draw.id,
    usedIds: draw.usedIds,
    clock: readyClock(turnMs(state.settings, false)),
    clues: [],
    wrong: [],
  };
  return draw.recycled ? emit(next, 'movies-recycled') : next;
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });

function finishRound(state: State, outcome: Outcome, points: number): State {
  const poster = posterById(state.posterId);
  const team = outcome === 'solved' ? state.teams[state.activeTeam] : null;
  const record: RoundRecord = {
    round: state.round,
    itemId: state.posterId ?? '',
    label: poster?.title ?? '',
    outcome,
    teamId: team?.id ?? null,
    points,
    steal: state.steal,
  };
  return stopClock({
    ...state,
    phase: 'roundOver',
    teams: award(state.teams, team?.id, points),
    history: [...state.history, record],
  });
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (!posterIds.length) return emit(state, 'no-posters');
      const settings: Settings = { mode: action.mode, turnSeconds: action.turnSeconds, rounds: cleanRounds(action.rounds) };
      const base: State = { ...state, settings, teams: makeTeams(action.mode, action.names), history: [], posterId: null };
      return dealRound(base, action.seed, 1, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'BUY_CLUE':
      if (state.phase !== 'playing' || state.clock.status === 'ready') return state;
      if (!canBuyClue(posterById(state.posterId), state.clues, action.clue)) return state;
      return emit({ ...state, clues: [...state.clues, action.clue] }, 'clue', { clue: action.clue });

    case 'GUESS': {
      const text = action.text.trim();
      if (state.phase !== 'playing' || !text || !isWithinTime(state.clock, action.now)) return state;
      const poster = posterById(state.posterId);
      if (poster && (isExactTitle(poster, text) || isGuessCorrect(poster, text))) {
        const points = currentPoints(state, Math.min(action.now, state.clock.endsAt ?? action.now));
        const team = state.teams[state.activeTeam];
        return emit(finishRound(state, 'solved', points), 'solved', { teamName: team.name, points });
      }
      const key = titleKey(text);
      const wrong = [text, ...state.wrong.filter((w) => titleKey(w) !== key)].slice(0, MAX_WRONG);
      return emit({ ...state, wrong }, 'wrong', { guess: text });
    }

    case 'TIME_UP': {
      if (state.phase !== 'playing' || !isTimeUp(state.clock, action.now)) return state;
      if (state.settings.mode === 'teams' && !state.steal && state.teams.length > 1) {
        const activeTeam = (state.activeTeam + 1) % state.teams.length;
        return emit(
          // Clues the first team bought don't count against the stealing team.
          { ...state, activeTeam, steal: true, clues: [], clock: readyClock(turnMs(state.settings, true)) },
          'timeout-steal',
          { teamName: state.teams[activeTeam].name },
        );
      }
      return emit(finishRound(state, 'unsolved', 0), 'timeout');
    }

    case 'GIVE_UP':
      return state.phase === 'playing' ? emit(finishRound(state, 'revealed', 0), 'revealed') : state;

    case 'SWAP_POSTER': {
      if (state.phase !== 'playing' || state.clock.status !== 'ready' || state.steal) return state;
      const failedIds =
        action.failed && state.posterId ? [...state.failedIds.filter((id) => id !== state.posterId), state.posterId] : state.failedIds;
      // The swapped poster stays in usedIds, so it won't come straight back.
      const next = dealRound({ ...state, failedIds }, action.seed, state.round, state.startTeam);
      return emit(next, 'poster-failed');
    }

    case 'NEXT_ROUND': {
      if (state.phase !== 'roundOver') return state;
      if (roundsDone(state.settings.rounds, state.round)) return { ...state, phase: 'finished' };
      return dealRound(state, action.seed, state.round + 1, (state.startTeam + 1) % state.teams.length);
    }

    case 'END_GAME':
      return state.phase === 'playing' || state.phase === 'roundOver' ? stopClock({ ...state, phase: 'finished' }) : state;

    case 'NEW_GAME':
      return {
        ...createInitialState(),
        settings: state.settings,
        teams: state.teams.map((t) => ({ ...t, score: 0 })),
        usedIds: state.usedIds,
        posterId: state.posterId,
        seq: state.seq,
      };
  }
}

export function validate(value: unknown): value is State {
  const s = value as State;
  if (!s || s.version !== VERSION || !PHASES.includes(s.phase) || !Array.isArray(s.teams) || !s.teams.length) return false;
  if (!Array.isArray(s.usedIds) || !Array.isArray(s.failedIds) || !Array.isArray(s.history) || !Array.isArray(s.wrong)) return false;
  if (!s.clock || typeof s.clock.durationMs !== 'number') return false;
  return s.phase === 'setup' || s.phase === 'finished' || posterById(s.posterId) != null;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
