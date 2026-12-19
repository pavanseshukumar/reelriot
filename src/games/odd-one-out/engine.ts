/**
 * Odd One Out: four Telugu movies. Three share a person (a lead actor, the director or the
 * music director); one doesn't. Tap the odd one to score. Players never have to name the link:
 * it's revealed after the round, right or wrong. The links and films are Missing Link's
 * (hotcold-pool.json).
 * Turn pattern A: a wrong tap or running out of time before tapping passes one steal to the
 * next team, at half time and half points, with the wrong film struck out.
 */
import { isTimeUp, isWithinTime, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
import { award, emit, PHASES, stealSeconds, type Outcome, type Phase, type RoundRecord } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { drawWithoutRepeat, mulberry32, seedFrom, shuffle } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';
import { commonPeople, famousFilmIds, filmById, linkIds, makePuzzle, personName, type Role } from '../missing-link/engine';

export const VERSION = 2;
export const TURN_OPTIONS = [30, 45, 60] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

/** Tapping the odd one scores this (half on a steal). */
export const PICK_POINTS = 100;
/** The odd film comes from about the same years, so the dates don't give it away. */
const ERA_YEARS = 8;

/** rounds: how many before the game ends; 0 = endless. */
export type Settings = { mode: Mode; turnSeconds: TurnSeconds; rounds: number };

export type Puzzle = {
  linkId: string;
  person: string;
  role: Role;
  /** All four films in display order. */
  films: string[];
  oddId: string;
};

/** The three films that share the link. */
export const linkedFilms = (p: Puzzle) => p.films.filter((id) => id !== p.oddId);

/** True when no three of the four films, other than the linked three, share anyone. */
function onlyOneTrio(films: string[], oddId: string) {
  return films
    .filter((id) => id !== oddId)
    .every((left) => commonPeople(films.filter((id) => id !== left)).length === 0);
}

export function makeOddPuzzle(linkId: string, seed: number): Puzzle | null {
  const base = makePuzzle(linkId, seed);
  if (!base) return null;
  const rand = mulberry32(seedFrom(seed));
  const years = base.films.map((id) => filmById(id)?.year ?? 0);
  const mid = years[1];
  const outsiders = famousFilmIds.filter((id) => !base.films.includes(id) && !commonPeople([...base.films, id]).length);
  const near = outsiders.filter((id) => Math.abs((filmById(id)?.year ?? 0) - mid) <= ERA_YEARS);
  for (const pool of [near, outsiders]) {
    for (const oddId of shuffle(pool, rand).slice(0, 40)) {
      const all = [...base.films, oddId];
      if (!onlyOneTrio(all, oddId)) continue;
      return { linkId, person: base.person, role: base.role, films: shuffle(all, rand), oddId };
    }
  }
  return null;
}

/* ---------- state ---------- */

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  round: number;
  startTeam: number;
  activeTeam: number;
  steal: boolean;
  puzzle: Puzzle | null;
  /** Films tapped that weren't the odd one (struck out for the steal). */
  struck: string[];
  clock: Clock;
  usedIds: string[];
  history: RoundRecord[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; turnSeconds: TurnSeconds; rounds?: number; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'PICK'; filmId: string; now: number }
  | { type: 'TIME_UP'; now: number }
  | { type: 'GIVE_UP' }
  | { type: 'NEXT_ROUND'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

const turnMs = (s: Settings, steal: boolean) => (steal ? stealSeconds(s.turnSeconds) : s.turnSeconds) * 1000;
const half = (points: number, steal: boolean) => (steal ? Math.round(points / 2) : points);

/** What a right tap is worth now. */
export const worthNow = (s: Pick<State, 'steal'>) => half(PICK_POINTS, s.steal);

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
    puzzle: null,
    struck: [],
    clock: readyClock(turnMs(settings, false)),
    usedIds: [],
    history: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealRound(state: State, seed: number, round: number, startTeam: number): State {
  let used = state.usedIds;
  let recycled = false;
  // A link with no clean odd film is skipped; try a few draws.
  for (let tries = 0; tries < 12; tries++) {
    const draw = drawWithoutRepeat(linkIds, used, (seed + tries * 0.618034) % 1, state.puzzle?.linkId ?? null);
    if (!draw.id) break;
    used = draw.usedIds;
    recycled ||= draw.recycled;
    const puzzle = makeOddPuzzle(draw.id, (seed * 7919 + tries) % 1);
    if (!puzzle) continue;
    const next: State = {
      ...state,
      phase: 'playing',
      round,
      startTeam,
      activeTeam: startTeam,
      steal: false,
      puzzle,
      struck: [],
      usedIds: used,
      clock: readyClock(turnMs(state.settings, false)),
    };
    return recycled ? emit(next, 'movies-recycled') : next;
  }
  return emit({ ...state, phase: 'finished' }, 'no-puzzles');
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });

function finishRound(state: State, points: number, outcome: Outcome): State {
  const team = points > 0 ? state.teams[state.activeTeam] : null;
  const record: RoundRecord = {
    round: state.round,
    itemId: state.puzzle?.linkId ?? '',
    label: personName(state.puzzle?.person ?? ''),
    outcome,
    teamId: team?.id ?? null,
    points,
    steal: state.steal,
  };
  return stopClock({ ...state, phase: 'roundOver', teams: award(state.teams, team?.id, points), history: [...state.history, record] });
}

/** The tap went wrong or the clock ran out before it: a steal, or the round ends. */
function missTap(state: State, struck: string[], event: string): State {
  if (state.settings.mode === 'teams' && !state.steal && state.teams.length > 1) {
    const activeTeam = (state.activeTeam + 1) % state.teams.length;
    return emit({ ...state, struck, activeTeam, steal: true, clock: readyClock(turnMs(state.settings, true)) }, `${event}-steal`, {
      teamName: state.teams[activeTeam].name,
    });
  }
  return emit(finishRound({ ...state, struck }, 0, 'unsolved'), event);
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (!linkIds.length) return emit(state, 'no-puzzles');
      const settings: Settings = { mode: action.mode, turnSeconds: action.turnSeconds, rounds: cleanRounds(action.rounds) };
      return dealRound({ ...state, settings, teams: makeTeams(action.mode, action.names), history: [], puzzle: null }, action.seed, 1, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'PICK': {
      const p = state.puzzle;
      if (state.phase !== 'playing' || !p || !isWithinTime(state.clock, action.now)) return state;
      if (!p.films.includes(action.filmId) || state.struck.includes(action.filmId)) return state;
      if (action.filmId === p.oddId) {
        const points = worthNow(state);
        return emit(finishRound(state, points, 'solved'), 'solved', { teamName: state.teams[state.activeTeam].name, points });
      }
      return missTap(state, [...state.struck, action.filmId], 'odd-wrong');
    }

    case 'TIME_UP': {
      if (state.phase !== 'playing' || !isTimeUp(state.clock, action.now)) return state;
      return missTap(state, state.struck, 'timeout');
    }

    case 'GIVE_UP':
      if (state.phase !== 'playing') return state;
      return emit(finishRound(state, 0, 'revealed'), 'revealed');

    case 'NEXT_ROUND':
      if (state.phase !== 'roundOver') return state;
      if (roundsDone(state.settings.rounds, state.round)) return { ...state, phase: 'finished' };
      return dealRound(state, action.seed, state.round + 1, (state.startTeam + 1) % state.teams.length);

    case 'END_GAME':
      return state.phase === 'playing' || state.phase === 'roundOver' ? stopClock({ ...state, phase: 'finished' }) : state;

    case 'NEW_GAME':
      return {
        ...createInitialState(),
        settings: state.settings,
        teams: state.teams.map((t) => ({ ...t, score: 0 })),
        usedIds: state.usedIds,
        puzzle: state.puzzle,
        seq: state.seq,
      };
  }
}

export function validate(value: unknown): value is State {
  const s = value as State;
  if (!s || s.version !== VERSION || !PHASES.includes(s.phase) || !Array.isArray(s.teams) || !s.teams.length) return false;
  if (!Array.isArray(s.usedIds) || !Array.isArray(s.history) || !Array.isArray(s.struck) || !s.clock) return false;
  if (s.phase === 'setup' || s.phase === 'finished') return true;
  const p = s.puzzle;
  return !!p && p.films.length === 4 && p.films.includes(p.oddId) && p.films.every((id) => filmById(id));
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
