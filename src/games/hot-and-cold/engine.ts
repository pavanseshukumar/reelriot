/**
 * Hot & Cold (spec §3.3): each round hides a secret Telugu movie. Teams take turns
 * guessing any movie; every guess lands on one shared board with a temperature and
 * chips naming what it shares with the secret. Whoever names the secret takes the pot.
 */
import pool from '../../data/hotcold-pool.json';
import { isTimeUp, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
import { award, emit, PHASES, type Phase, type RoundRecord } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { mulberry32, seedFrom, shuffle } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';
import { titleKey } from '../../lib/title-match';

export const VERSION = 1;
export const TURN_OPTIONS = [20, 30, 45] as const;
/** The standard choices on the setup screen (∞ and Custom sit beside them). */
export const ROUND_OPTIONS = [1, 3, 5] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];
/** A round count, or 0 for endless (see lib/rounds). */
export type Rounds = number;

export const MAX_POT = 100;
export const MIN_POT = 20;
export const GUESS_COST = 4;
export const HINT_COST = 10;
const STAR_FILM_LIMIT = 120;
const RECENT_LIMIT = 120;
const SEARCH_LIMIT = 6;

export type Settings = { mode: Mode; rounds: Rounds; turnSeconds: TurnSeconds };

/* ---------- pool ---------- */

export type PoolMovie = {
  id: string;
  title: string;
  year?: number;
  aliases?: string[];
  links: number;
  /** Person ids: directors, cast (billing order when billed), composers. */
  d: string[];
  c: string[];
  m: string[];
  g: string[];
  billed?: boolean;
};

const data = pool as { fetchedAt: string; people: Record<string, string>; movies: PoolMovie[] };
const SNAPSHOT_YEAR = new Date(data.fetchedAt).getFullYear();
const movies = data.movies.filter((m) => m.year == null || m.year <= SNAPSHOT_YEAR);
const byId = new Map(movies.map((m) => [m.id, m]));
export const poolMovie = (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);
export const personName = (id: string) => data.people[id] ?? 'Unknown';

function counts(field: 'c' | 'g') {
  const map = new Map<string, number>();
  for (const m of movies) for (const k of m[field]) map.set(k, (map.get(k) ?? 0) + 1);
  return map;
}
const castCount = counts('c');
const genreCount = counts('g');
const rarityOf = (map: Map<string, number>) => {
  const max = Math.log(Math.max(2, ...map.values()));
  return (k: string) => 1 - Math.log(map.get(k) ?? 1) / max;
};
const castRarity = rarityOf(castCount);
const genreRarity = rarityOf(genreCount);

/** Well-known films only: from 2000, sitelinks ≥ 4, a director and two cast. */
export const secretPool = movies.filter((m) => (m.year ?? 0) >= 2000 && m.links >= 4 && m.d.length >= 1 && m.c.length >= 2);

/* ---------- the frozen secret ---------- */

type Named = { id: string; name: string };
type Weighted = Named & { w: number };

export type HintKey = 'decade' | 'music' | 'director' | 'star';
export const HINT_ORDER: readonly HintKey[] = ['decade', 'director', 'music', 'star'];
export const HINT_LABEL: Record<HintKey, string> = {
  decade: 'Decade',
  director: 'Directed by',
  music: 'Music by',
  star: 'Starring',
};

/** Names and weights are baked in, so a saved round can be scored and shown without the pool. */
export type Secret = {
  id: string;
  title: string;
  year: number | null;
  directors: Named[];
  cast: Weighted[];
  composers: Named[];
  genres: Weighted[];
  hints: Record<HintKey, string | null>;
};

const names = (ids: string[]) => ids.map((id) => ({ id, name: personName(id) }));
const joinNames = (list: Named[]) => (list.length ? list.map((p) => p.name).join(' & ') : null);

function starOf(m: PoolMovie): string | null {
  if (!m.c.length) return null;
  if (m.billed) return m.c[0];
  // Without billing order: the busiest actor who isn't a character actor.
  const leads = m.c.filter((id) => (castCount.get(id) ?? 0) < STAR_FILM_LIMIT);
  return [...(leads.length ? leads : m.c)].sort((a, b) => (castCount.get(b) ?? 0) - (castCount.get(a) ?? 0))[0];
}

export function freezeSecret(m: PoolMovie): Secret {
  const directors = names(m.d);
  const composers = names(m.m);
  const star = starOf(m);
  return {
    id: m.id,
    title: m.title,
    year: m.year ?? null,
    directors,
    cast: names(m.c).map((p) => ({ ...p, w: 2 + 22 * castRarity(p.id) })),
    composers,
    genres: m.g.map((g) => ({ id: g, name: g, w: 1 + 5 * genreRarity(g) })),
    hints: {
      decade: m.year ? `the ${Math.floor(m.year / 10) * 10}s` : null,
      director: joinNames(directors),
      music: joinNames(composers),
      star: star ? personName(star) : null,
    },
  };
}

/* ---------- temperature ---------- */

export type ChipKind = 'director' | 'cast' | 'music' | 'genre' | 'year';
export type Chip = { kind: ChipKind; text: string };

export const BANDS = [
  { min: 100, label: 'Found it' },
  { min: 70, label: 'Burning' },
  { min: 45, label: 'Hot' },
  { min: 25, label: 'Warm' },
  { min: 10, label: 'Cold' },
  { min: 0, label: 'Freezing' },
] as const;
export const bandOf = (temp: number) => BANDS.find((b) => temp >= b.min)!.label;

export function yearChip(secretYear: number | null, guessYear: number | null | undefined): string | null {
  if (secretYear == null || guessYear == null) return null;
  const dy = secretYear - guessYear;
  if (dy === 0) return 'Same year';
  const n = Math.abs(dy);
  return `Secret is ${n} year${n === 1 ? '' : 's'} ${dy > 0 ? 'newer' : 'older'}`;
}

export function temperature(secret: Secret, m: PoolMovie): { temp: number; chips: Chip[] } {
  if (m.id === secret.id) return { temp: 100, chips: [] };
  const chips: Chip[] = [];
  let temp = 0;

  const dirs = secret.directors.filter((p) => m.d.includes(p.id));
  if (dirs.length) {
    temp += 30;
    dirs.forEach((p) => chips.push({ kind: 'director', text: p.name }));
  }
  const cast = secret.cast.filter((p) => m.c.includes(p.id));
  temp += Math.min(40, cast.reduce((n, p) => n + p.w, 0));
  cast.forEach((p) => chips.push({ kind: 'cast', text: p.name }));

  const music = secret.composers.filter((p) => m.m.includes(p.id));
  if (music.length) {
    temp += 12;
    music.forEach((p) => chips.push({ kind: 'music', text: p.name }));
  }
  if (secret.year != null && m.year != null) {
    temp += 12 * Math.max(0, 1 - Math.abs(secret.year - m.year) / 8);
  }
  const genres = secret.genres.filter((g) => m.g.includes(g.id));
  temp += Math.min(6, genres.reduce((n, g) => n + g.w, 0));
  genres.forEach((g) => chips.push({ kind: 'genre', text: g.name }));

  const year = yearChip(secret.year, m.year);
  if (year) chips.push({ kind: 'year', text: year });
  return { temp: Math.min(99, Math.round(temp)), chips };
}

/* ---------- search ---------- */

const searchKeys = movies.map((m) => ({ m, keys: [m.title, ...(m.aliases ?? [])].map(titleKey).filter(Boolean) }));

/** Exact key first, then prefix, then substring; better-known then newer films first. */
export function searchMovies(query: string, limit = SEARCH_LIMIT): PoolMovie[] {
  const q = titleKey(query);
  if (!q) return [];
  const hits: { m: PoolMovie; rank: number }[] = [];
  for (const { m, keys } of searchKeys) {
    let rank = 3;
    for (const k of keys) {
      if (k === q) rank = Math.min(rank, 0);
      else if (k.startsWith(q)) rank = Math.min(rank, 1);
      else if (k.includes(q)) rank = Math.min(rank, 2);
    }
    if (rank < 3) hits.push({ m, rank });
  }
  hits.sort((a, b) => a.rank - b.rank || b.m.links - a.m.links || (b.m.year ?? 0) - (a.m.year ?? 0));
  return hits.slice(0, limit).map((h) => h.m);
}

/* ---------- state ---------- */

export type BoardEntry = {
  movieId: string;
  title: string;
  year: number | null;
  temp: number;
  chips: Chip[];
  teamId: string;
};

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  round: number;
  activeTeam: number;
  secret: Secret | null;
  board: BoardEntry[];
  hints: HintKey[];
  clock: Clock;
  clockId: number;
  history: RoundRecord[];
  recentIds: string[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; rounds: Rounds; turnSeconds: TurnSeconds; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'GUESS'; movieId: string; now: number }
  | { type: 'BUY_HINT'; hint: HintKey }
  | { type: 'REVEAL' }
  | { type: 'TIME_UP'; now: number; clockId: number }
  | { type: 'NEXT_ROUND'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

const turnMs = (s: Settings) => s.turnSeconds * 1000;

export function pot(state: Pick<State, 'board' | 'hints'>) {
  return Math.max(MIN_POT, MAX_POT - GUESS_COST * state.board.length - HINT_COST * state.hints.length);
}

export const canBuyHint = (state: State, hint: HintKey) =>
  state.secret != null && state.secret.hints[hint] != null && !state.hints.includes(hint);

export function createInitialState(): State {
  const settings: Settings = { mode: 'teams', rounds: 3, turnSeconds: 30 };
  return {
    version: VERSION,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []),
    round: 0,
    activeTeam: 0,
    secret: null,
    board: [],
    hints: [],
    clock: readyClock(turnMs(settings)),
    clockId: 0,
    history: [],
    recentIds: [],
    seq: 0,
    lastEvent: null,
  };
}

/** Picks a secret not played recently (falls back to any). */
export function pickSecret(seed: number, recent: readonly string[]): PoolMovie | null {
  const rand = mulberry32(seedFrom(seed));
  const fresh = secretPool.filter((m) => !recent.includes(m.id));
  return shuffle(fresh.length ? fresh : secretPool, rand)[0] ?? null;
}

function dealRound(state: State, seed: number, round: number): State {
  const m = pickSecret(seed, state.recentIds);
  if (!m) return emit(state, 'no-movies');
  return {
    ...state,
    phase: 'playing',
    round,
    // Each round opens with the next team in line.
    activeTeam: (round - 1) % state.teams.length,
    secret: freezeSecret(m),
    board: [],
    hints: [],
    clock: readyClock(turnMs(state.settings)),
    recentIds: [...state.recentIds.filter((id) => id !== m.id), m.id].slice(-RECENT_LIMIT),
  };
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });
const canAct = (s: State) => s.phase === 'playing' && s.clock.status === 'running';

function endRound(state: State, outcome: RoundRecord['outcome'], teamId: string | null, points: number): State {
  const secret = state.secret!;
  const record: RoundRecord = {
    round: state.round,
    itemId: secret.id,
    label: secret.title,
    outcome,
    teamId,
    points,
    steal: false,
  };
  return stopClock({ ...state, phase: 'roundOver', teams: award(state.teams, teamId, points), history: [...state.history, record] });
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      const settings: Settings = { mode: action.mode, rounds: cleanRounds(action.rounds), turnSeconds: action.turnSeconds };
      const teams = makeTeams(action.mode, action.names);
      const base: State = { ...state, settings, teams, history: [], clock: readyClock(turnMs(settings)) };
      const next = dealRound(base, action.seed, 1);
      return next.phase === 'playing' ? emit(next, 'dealt') : next;
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now), clockId: state.clockId + 1 };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'GUESS': {
      if (!canAct(state) || !state.secret) return state;
      const movie = poolMovie(action.movieId);
      if (!movie) return state;
      const team = state.teams[state.activeTeam];
      const existing = state.board.find((e) => e.movieId === movie.id);
      if (existing) return emit(state, 'already', { title: movie.title, temp: existing.temp });

      if (movie.id === state.secret.id) {
        const points = pot(state);
        return emit(endRound(state, 'solved', team.id, points), 'found', { teamName: team.name, points });
      }

      const { temp, chips } = temperature(state.secret, movie);
      const entry: BoardEntry = { movieId: movie.id, title: movie.title, year: movie.year ?? null, temp, chips, teamId: team.id };
      // A wrong guess passes the turn and the next team's clock starts straight away.
      const activeTeam = (state.activeTeam + 1) % state.teams.length;
      return emit(
        {
          ...state,
          board: [...state.board, entry],
          activeTeam,
          clock: startClock(readyClock(turnMs(state.settings)), action.now),
          clockId: state.clockId + 1,
        },
        'guessed',
        { title: movie.title, temp, band: bandOf(temp), teamName: team.name },
      );
    }

    case 'BUY_HINT':
      if (!canAct(state) || !canBuyHint(state, action.hint)) return state;
      return emit({ ...state, hints: [...state.hints, action.hint] }, 'hint', { hint: action.hint });

    case 'REVEAL':
      if (state.phase !== 'playing' || !state.secret) return state;
      return emit(endRound(state, 'revealed', null, 0), 'revealed', { title: state.secret.title });

    case 'TIME_UP': {
      if (!canAct(state) || action.clockId !== state.clockId || !isTimeUp(state.clock, action.now)) return state;
      const team = state.teams[state.activeTeam];
      if (state.settings.mode === 'solo') {
        return emit(endRound(state, 'unsolved', null, 0), 'timeout-reveal', { title: state.secret!.title });
      }
      // A timeout hands over with a ready card, so an empty room doesn't spin forever.
      const activeTeam = (state.activeTeam + 1) % state.teams.length;
      return emit({ ...state, activeTeam, clock: readyClock(turnMs(state.settings)) }, 'timeout', { teamName: team.name });
    }

    case 'NEXT_ROUND': {
      if (state.phase !== 'roundOver') return state;
      if (roundsDone(state.settings.rounds, state.round)) return emit({ ...state, phase: 'finished' }, 'game-over');
      return dealRound(state, action.seed, state.round + 1);
    }

    case 'END_GAME':
      return state.phase === 'playing' || state.phase === 'roundOver'
        ? stopClock({ ...state, phase: 'finished' })
        : state;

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
  if (!Array.isArray(s.board) || !Array.isArray(s.hints) || !Array.isArray(s.history) || !Array.isArray(s.recentIds)) return false;
  if (!s.clock || typeof s.clockId !== 'number' || typeof s.round !== 'number') return false;
  if (s.phase === 'playing' || s.phase === 'roundOver') return s.secret != null && Array.isArray(s.secret.cast);
  return true;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
