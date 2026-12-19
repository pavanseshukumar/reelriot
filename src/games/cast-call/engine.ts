/**
 * Star Pair and Director's Cut: name the movie from its people.
 * - Star Pair shows two actors (the 3rd and 4th billed). Adding a star shows the
 *   2nd billed, then the lead.
 * - Director's Cut shows the director and the 2nd-billed actor. Adding a star
 *   shows the lead.
 * Every extra star and every clue lowers the points. Turn pattern A: if the team runs
 * out of time, the next team gets one steal, seeing everything shown so far, at half
 * time and half points. Cast order is Wikidata's billing order (spec §2.2).
 */
import hotColdPool from '../../data/hotcold-pool.json';
import { isTimeUp, isWithinTime, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
import { canBuyClue, type ClueKey, type ClueSource } from '../../lib/clues';
import { award, emit, PHASES, stealSeconds, type Outcome, type Phase, type RoundRecord } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { drawWithoutRepeat } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';
import { isExactTitle, isGuessCorrect, titleKey } from '../../lib/title-match';

export const VERSION = 1;
export const TURN_OPTIONS = [30, 45, 60] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];
export type Kind = 'stars' | 'director';

export const MAX_POINTS = 100;
export const CLUE_COST = 15;
export const MIN_POINTS = 5;
const MAX_WRONG = 12;
const MIN_LINKS = 3;
const MIN_YEAR = 1985;

/** Per game: who shows at the start, who each extra star adds (billing indexes), what a star costs, which clues exist. */
export const KINDS = {
  stars: { start: [2, 3], extras: [1, 0], starCost: 20, clues: ['year', 'director', 'music'] as ClueKey[] },
  director: { start: [1], extras: [0], starCost: 30, clues: ['year', 'music'] as ClueKey[] },
} as const;

/** rounds: how many before the game ends; 0 = endless. */
export type Settings = { mode: Mode; turnSeconds: TurnSeconds; rounds: number };

/* ---------- movies ---------- */

type PoolMovie = { id: string; title: string; year: number; aliases?: string[]; links: number; d: string[]; c: string[]; m: string[]; billed?: boolean };
const pool = hotColdPool as unknown as { people: Record<string, string>; movies: PoolMovie[] };
export const personName = (id: string) => pool.people[id] ?? '';

export type CastMovie = PoolMovie & ClueSource;

const names = (ids: string[]) => ids.map(personName).filter(Boolean).join(' & ') || undefined;
const famous = pool.movies
  .filter((m) => m.links >= MIN_LINKS && m.year >= MIN_YEAR && m.billed)
  .map((m): CastMovie => ({ ...m, director: names(m.d.slice(0, 2)), music: names(m.m.slice(0, 2)) }));

/** Movies each game can deal: Star Pair needs 4 billed actors, Director's Cut a director and 2 actors. */
const idsFor: Record<Kind, string[]> = {
  stars: famous.filter((m) => m.c.length >= 4).map((m) => m.id),
  director: famous.filter((m) => m.d.length >= 1 && m.c.length >= 2).map((m) => m.id),
};
const byId = new Map(famous.map((m) => [m.id, m]));
export const movieById = (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);
export const movieCount = (kind: Kind) => idsFor[kind].length;

/** The people on the card right now: the director first (Director's Cut), then the actors in reveal order. */
export function shownPeople(kind: Kind, movie: CastMovie, extra: number): { role: 'director' | 'star'; name: string }[] {
  const k = KINDS[kind];
  const director = kind === 'director' ? [{ role: 'director' as const, name: names(movie.d.slice(0, 2)) ?? '' }] : [];
  const stars = [...k.start, ...k.extras.slice(0, extra)].map((i) => ({ role: 'star' as const, name: personName(movie.c[i]) }));
  return [...director, ...stars];
}

/** Clue values: Director's Cut has no director clue (it's on the card). */
export function clueSource(kind: Kind, movie: CastMovie | null): ClueSource | null {
  if (!movie) return null;
  return { year: movie.year, music: movie.music, ...(kind === 'stars' ? { director: movie.director } : {}) };
}

/* ---------- state ---------- */

export type State = {
  version: typeof VERSION;
  kind: Kind;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  round: number;
  startTeam: number;
  activeTeam: number;
  steal: boolean;
  movieId: string | null;
  /** Extra stars shown so far. */
  extra: number;
  clues: ClueKey[];
  clock: Clock;
  wrong: string[];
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
  | { type: 'GUESS'; text: string; now: number }
  | { type: 'ADD_STAR' }
  | { type: 'BUY_CLUE'; clue: ClueKey }
  | { type: 'TIME_UP'; now: number }
  | { type: 'GIVE_UP' }
  | { type: 'NEXT_ROUND'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

const turnMs = (s: Settings, steal: boolean) => (steal ? stealSeconds(s.turnSeconds) : s.turnSeconds) * 1000;

/** max(5, 100 − star cost per extra star − 15 per clue), halved on a steal. */
export function currentPoints(state: Pick<State, 'kind' | 'extra' | 'clues' | 'steal'>) {
  const base = MAX_POINTS - KINDS[state.kind].starCost * state.extra - CLUE_COST * state.clues.length;
  const points = state.steal ? Math.round(base / 2) : base;
  return Math.max(MIN_POINTS, points);
}

export const canAddStar = (s: Pick<State, 'kind' | 'extra'>) => s.extra < KINDS[s.kind].extras.length;

export function createInitialState(kind: Kind): State {
  const settings: Settings = { mode: 'teams', turnSeconds: 45, rounds: 5 };
  return {
    version: VERSION,
    kind,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []),
    round: 0,
    startTeam: 0,
    activeTeam: 0,
    steal: false,
    movieId: null,
    extra: 0,
    clues: [],
    clock: readyClock(turnMs(settings, false)),
    wrong: [],
    usedIds: [],
    history: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealRound(state: State, seed: number, round: number, startTeam: number): State {
  const draw = drawWithoutRepeat(idsFor[state.kind], state.usedIds, seed, state.movieId);
  if (!draw.id) return emit({ ...state, phase: 'finished' }, 'no-movies');
  const next: State = {
    ...state,
    phase: 'playing',
    round,
    startTeam,
    activeTeam: startTeam,
    steal: false,
    movieId: draw.id,
    usedIds: draw.usedIds,
    extra: 0,
    clues: [],
    clock: readyClock(turnMs(state.settings, false)),
    wrong: [],
  };
  return draw.recycled ? emit(next, 'movies-recycled') : next;
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });
const live = (s: State) => s.phase === 'playing' && s.clock.status !== 'ready';

function finishRound(state: State, outcome: Outcome, points: number): State {
  const movie = movieById(state.movieId);
  const team = outcome === 'solved' ? state.teams[state.activeTeam] : null;
  const record: RoundRecord = {
    round: state.round,
    itemId: state.movieId ?? '',
    label: movie?.title ?? '',
    outcome,
    teamId: team?.id ?? null,
    points,
    steal: state.steal,
  };
  return stopClock({ ...state, phase: 'roundOver', teams: award(state.teams, team?.id, points), history: [...state.history, record] });
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (!idsFor[state.kind].length) return emit(state, 'no-movies');
      const settings: Settings = { mode: action.mode, turnSeconds: action.turnSeconds, rounds: cleanRounds(action.rounds) };
      return dealRound({ ...state, settings, teams: makeTeams(action.mode, action.names), history: [], movieId: null }, action.seed, 1, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'ADD_STAR':
      if (!live(state) || !canAddStar(state)) return state;
      return emit({ ...state, extra: state.extra + 1 }, 'star');

    case 'BUY_CLUE': {
      if (!live(state) || !KINDS[state.kind].clues.includes(action.clue)) return state;
      if (!canBuyClue(clueSource(state.kind, movieById(state.movieId)), state.clues, action.clue)) return state;
      return emit({ ...state, clues: [...state.clues, action.clue] }, 'clue', { clue: action.clue });
    }

    case 'GUESS': {
      const text = action.text.trim();
      if (state.phase !== 'playing' || !text || !isWithinTime(state.clock, action.now)) return state;
      const movie = movieById(state.movieId);
      if (movie && (isExactTitle(movie, text) || isGuessCorrect(movie, text))) {
        const points = currentPoints(state);
        return emit(finishRound(state, 'solved', points), 'solved', { teamName: state.teams[state.activeTeam].name, points });
      }
      const k = titleKey(text);
      const wrong = [text, ...state.wrong.filter((w) => titleKey(w) !== k)].slice(0, MAX_WRONG);
      return emit({ ...state, wrong }, 'wrong', { guess: text });
    }

    case 'TIME_UP': {
      if (state.phase !== 'playing' || !isTimeUp(state.clock, action.now)) return state;
      if (state.settings.mode === 'teams' && !state.steal && state.teams.length > 1) {
        const activeTeam = (state.activeTeam + 1) % state.teams.length;
        // The stealing team sees everything shown so far, for half the points.
        return emit({ ...state, activeTeam, steal: true, clock: readyClock(turnMs(state.settings, true)) }, 'timeout-steal', {
          teamName: state.teams[activeTeam].name,
        });
      }
      return emit(finishRound(state, 'unsolved', 0), 'timeout');
    }

    case 'GIVE_UP':
      return state.phase === 'playing' ? emit(finishRound(state, 'revealed', 0), 'revealed') : state;

    case 'NEXT_ROUND':
      if (state.phase !== 'roundOver') return state;
      if (roundsDone(state.settings.rounds, state.round)) return { ...state, phase: 'finished' };
      return dealRound(state, action.seed, state.round + 1, (state.startTeam + 1) % state.teams.length);

    case 'END_GAME':
      return state.phase === 'playing' || state.phase === 'roundOver' ? stopClock({ ...state, phase: 'finished' }) : state;

    case 'NEW_GAME':
      return {
        ...createInitialState(state.kind),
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
  if (!s || s.version !== VERSION || !(s.kind in KINDS) || !PHASES.includes(s.phase) || !Array.isArray(s.teams) || !s.teams.length) return false;
  if (!Array.isArray(s.usedIds) || !Array.isArray(s.history) || !Array.isArray(s.wrong) || !Array.isArray(s.clues)) return false;
  if (!s.clock || typeof s.extra !== 'number') return false;
  return s.phase === 'setup' || s.phase === 'finished' || movieById(s.movieId) != null;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
