/**
 * Fill the Film: every team works down its own list of blanked-out movie titles.
 * The list is chained: each title starts with the last letter of the one before.
 * A right guess keeps the turn; a wrong guess, a letter, a clue or a give-up passes it.
 */
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { fillTheFilmExtraMovies, mergeMovies, moviePool, tileTitle, type Movie } from '../../data';
import { isTimeUp, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
import { canBuyClue, type ClueKey } from '../../lib/clues';
import { award, emit, PHASES, type Phase } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { mulberry32, seedFrom, shuffle } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';

export const VERSION = 1;
export const SIZE_OPTIONS = [6, 8, 10] as const;
/** 0 = untimed. */
export const TURN_OPTIONS = [0, 30, 45, 60] as const;
export type Size = (typeof SIZE_OPTIONS)[number];
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

export const POINTS_PER_HIDDEN = 10;
export const MIN_POINTS = 10;
export const FIRST_CLEAR_BONUS = 30;
const SEARCH_BUDGET = 40_000;
const RECENT_LIMIT = 120;

/** rounds: one round = one list per team; 0 = endless. */
export type Settings = { mode: Mode; size: Size; turnSeconds: TurnSeconds; rounds: number };

export type Entry = {
  movieId: string;
  /** One flag per letter of the title (letters only). */
  revealed: boolean[];
  status: 'open' | 'solved' | 'gaveUp';
  wrong: string[];
  clues: ClueKey[];
  points: number;
};

export type TeamList = { teamId: string; entries: Entry[]; done: boolean };

/** After a letter, clue or give-up, everyone sees it before the turn passes. */
export type Shown = { kind: 'letter'; index: number } | { kind: 'clue'; clue: ClueKey } | { kind: 'gaveUp'; movieId: string };

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  lists: TeamList[];
  /** Lists from rounds already played (for the results screen). */
  pastLists?: TeamList[];
  /** 1-based; missing in saves from before rounds existed. */
  round?: number;
  /** Seed the game was started with; later rounds deal from it. */
  seed?: number;
  activeTeam: number;
  shown: Shown | null;
  clock: Clock;
  /** Bumped whenever the clock (re)starts; TIME_UP must carry the id it was started from. */
  clockId: number;
  firstFinisher: string | null;
  chained: boolean;
  recentIds: string[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; size: Size; turnSeconds: TurnSeconds; rounds?: number; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'GUESS'; text: string; now: number }
  | { type: 'REVEAL_LETTER'; index: number }
  | { type: 'BUY_CLUE'; clue: ClueKey }
  | { type: 'GIVE_UP' }
  | { type: 'CONTINUE'; now: number }
  | { type: 'TIME_UP'; now: number; clockId: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

/* ---------- pool ---------- */

export const lettersOf = (title: string) => (tileTitle(title) ?? '').replace(/ /g, '');

const pool: Movie[] = mergeMovies(moviePool, fillTheFilmExtraMovies).filter(
  (m) => (m.links == null || (m.year ?? 0) >= 2000) && tileTitle(m.title) != null,
);
const byId = new Map(pool.map((m) => [m.id, m]));
export const movieById = (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);
const lettersById = (id: string) => lettersOf(byId.get(id)?.title ?? '');

/* ---------- chain building ---------- */

/**
 * Depth-first search for chains (each title starts with the previous one's last letter).
 * Tries the full length for every team with no movie shared, then shrinks to 3.
 * Falls back to plain unchained lists. Returns the lists and whether they chain.
 */
export function buildLists(teamCount: number, size: number, random: number, recent: readonly string[] = []) {
  const rand = mulberry32(seedFrom(random));
  const attempt = (candidates: Movie[]) => {
    const byFirst = new Map<string, string[]>();
    for (const m of shuffle(candidates, rand)) {
      const first = lettersOf(m.title)[0];
      byFirst.set(first, [...(byFirst.get(first) ?? []), m.id]);
    }
    let steps = 0;
    for (let len = size; len >= 3; len--) {
      const used = new Set<string>();
      const lists: string[][] = [];
      for (let t = 0; t < teamCount; t++) {
        const path: string[] = [];
        const dfs = (): boolean => {
          if (path.length === len) return true;
          if (++steps > SEARCH_BUDGET) return false;
          const options =
            path.length === 0
              ? shuffle([...byFirst.values()].flat(), rand)
              : (byFirst.get(lettersById(path[path.length - 1]).slice(-1)) ?? []);
          for (const id of options) {
            if (used.has(id) || path.includes(id)) continue;
            path.push(id);
            if (dfs()) return true;
            path.pop();
            if (steps > SEARCH_BUDGET) return false;
          }
          return false;
        };
        if (!dfs()) break;
        path.forEach((id) => used.add(id));
        lists.push([...path]);
      }
      if (lists.length === teamCount) return lists;
      if (steps > SEARCH_BUDGET) return null;
    }
    return null;
  };

  const fresh = pool.filter((m) => !recent.includes(m.id));
  const chains = (fresh.length >= teamCount * size * 3 ? attempt(fresh) : null) ?? attempt(pool);
  if (chains) return { lists: chains, chained: true };

  const ids = shuffle(
    pool.map((m) => m.id),
    rand,
  );
  return {
    lists: Array.from({ length: teamCount }, (_, t) => ids.slice(t * size, t * size + size)),
    chained: false,
  };
}

/** First letter plus one random other letter showing; 3 letters or fewer show only the first. */
function startingReveal(id: string, rand: () => number) {
  const n = lettersById(id).length;
  const revealed = Array<boolean>(n).fill(false);
  revealed[0] = true;
  if (n > 3) revealed[1 + Math.floor(rand() * (n - 1))] = true;
  return revealed;
}

/* ---------- helpers ---------- */

export const currentIndex = (list: TeamList) => list.entries.findIndex((e) => e.status === 'open');
export const hiddenCount = (e: Entry) => e.revealed.filter((r) => !r).length;
export const activeList = (s: State) => s.lists[s.activeTeam];

const turnMs = (s: Settings) => s.turnSeconds * 1000;

export function createInitialState(): State {
  const settings: Settings = { mode: 'teams', size: 8, turnSeconds: 45, rounds: 1 };
  return {
    version: VERSION,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []),
    lists: [],
    activeTeam: 0,
    shown: null,
    clock: readyClock(turnMs(settings)),
    clockId: 0,
    firstFinisher: null,
    chained: true,
    recentIds: [],
    seq: 0,
    lastEvent: null,
  };
}

function updateEntry(state: State, fn: (e: Entry) => Entry): State {
  const list = activeList(state);
  const i = currentIndex(list);
  if (i < 0) return state;
  const entries = list.entries.map((e, j) => (j === i ? fn(e) : e));
  const done = entries.every((e) => e.status !== 'open');
  const lists = state.lists.map((l, j) => (j === state.activeTeam ? { ...l, entries, done } : l));
  return { ...state, lists };
}

/** Next team with movies left, or null when every list is done. */
function nextActive(state: State) {
  const n = state.teams.length;
  for (let k = 1; k <= n; k++) {
    const j = (state.activeTeam + k) % n;
    if (!state.lists[j].done) return j;
  }
  return null;
}

function stopClock(state: State): State {
  return { ...state, clock: { ...state.clock, status: 'paused', endsAt: null } };
}

/** Deal a fresh list to every team, back to the first team's ready card. Null if the pool ran dry. */
function deal(state: State, teams: Team[], seed: number): State | null {
  const { size } = state.settings;
  const { lists, chained } = buildLists(teams.length, size, seed, state.recentIds);
  if (lists.some((l) => l.length === 0)) return null;
  const rand = mulberry32(seedFrom(seed) ^ 0x9e3779b9);
  const dealt = lists.flat();
  return emit(
    {
      ...state,
      phase: 'playing' as const,
      teams,
      lists: teams.map((t, i) => ({
        teamId: t.id,
        done: false,
        entries: lists[i].map((movieId) => ({
          movieId,
          revealed: startingReveal(movieId, rand),
          status: 'open' as const,
          wrong: [],
          clues: [],
          points: 0,
        })),
      })),
      activeTeam: 0,
      shown: null,
      clock: readyClock(turnMs(state.settings)),
      firstFinisher: null,
      chained,
      recentIds: [...state.recentIds.filter((id) => !dealt.includes(id)), ...dealt].slice(-RECENT_LIMIT),
    },
    chained ? 'dealt' : 'dealt-unchained',
  );
}

/** Hand the turn on: a ready card for the next team, or straight back on for solo. */
function passTurn(state: State, now: number): State {
  const next = nextActive(state);
  if (next == null) {
    const round = state.round ?? 1;
    if (roundsDone(state.settings.rounds, round)) return emit(stopClock({ ...state, phase: 'finished', shown: null }), 'game-over');
    const dealt = deal(
      { ...state, pastLists: [...(state.pastLists ?? []), ...state.lists], round: round + 1 },
      state.teams,
      ((state.seed ?? 0.5) + round * 0.6180339887) % 1,
    );
    if (dealt) return emit(dealt, 'new-round', { round: round + 1 });
    return emit(stopClock({ ...state, phase: 'finished', shown: null }), 'game-over');
  }
  const base: State = { ...state, activeTeam: next, shown: null, clock: readyClock(turnMs(state.settings)) };
  if (state.settings.mode === 'solo') {
    return { ...base, clock: startClock(base.clock, now), clockId: state.clockId + 1 };
  }
  return base;
}

const canAct = (s: State) => s.phase === 'playing' && s.shown == null && s.clock.status === 'running';

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      const settings: Settings = {
        mode: action.mode,
        size: action.size,
        turnSeconds: action.turnSeconds,
        rounds: cleanRounds(action.rounds, 1),
      };
      const teams = makeTeams(action.mode, action.names);
      const dealt = deal({ ...state, settings, teams, pastLists: [], round: 1, seed: action.seed }, teams, action.seed);
      return dealt ?? emit(state, 'no-movies');
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now), clockId: state.clockId + 1 };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'GUESS': {
      if (!canAct(state)) return state;
      const list = activeList(state);
      const entry = list.entries[currentIndex(list)];
      if (!entry) return state;
      const typed = action.text.toUpperCase().replace(/[^A-Z]/g, '');
      if (!typed) return state;
      const team = state.teams[state.activeTeam];

      if (typed === lettersById(entry.movieId)) {
        const points = Math.max(MIN_POINTS, POINTS_PER_HIDDEN * hiddenCount(entry));
        let next = updateEntry(state, (e) => ({ ...e, status: 'solved', points, revealed: e.revealed.map(() => true) }));
        next = { ...next, teams: award(next.teams, team.id, points) };
        const cleared = next.lists[next.activeTeam].done;
        if (cleared && next.firstFinisher == null && next.settings.mode === 'teams') {
          next = { ...next, firstFinisher: team.id, teams: award(next.teams, team.id, FIRST_CLEAR_BONUS) };
          next = emit(next, 'first-clear', { teamName: team.name, points, bonus: FIRST_CLEAR_BONUS });
        } else {
          next = emit(next, 'solved', { teamName: team.name, points });
        }
        if (cleared) return passTurn(next, action.now);
        // Keep the turn; the timer restarts after every right answer.
        return { ...next, clock: startClock(readyClock(turnMs(next.settings)), action.now), clockId: next.clockId + 1 };
      }

      const wrongState = updateEntry(state, (e) => ({ ...e, wrong: [...e.wrong, action.text.trim()].slice(-12) }));
      return emit(passTurn(stopClock(wrongState), action.now), 'wrong', { guess: action.text.trim(), teamName: team.name });
    }

    case 'REVEAL_LETTER': {
      if (!canAct(state)) return state;
      const list = activeList(state);
      const entry = list.entries[currentIndex(list)];
      // At least one blank always stays hidden.
      if (!entry || entry.revealed[action.index] !== false || hiddenCount(entry) < 2) return state;
      const next = updateEntry(state, (e) => ({ ...e, revealed: e.revealed.map((r, i) => r || i === action.index) }));
      return emit(stopClock({ ...next, shown: { kind: 'letter', index: action.index } }), 'letter');
    }

    case 'BUY_CLUE': {
      if (!canAct(state)) return state;
      const list = activeList(state);
      const entry = list.entries[currentIndex(list)];
      if (!entry || !canBuyClue(movieById(entry.movieId), entry.clues, action.clue)) return state;
      const next = updateEntry(state, (e) => ({ ...e, clues: [...e.clues, action.clue] }));
      return emit(stopClock({ ...next, shown: { kind: 'clue', clue: action.clue } }), 'clue');
    }

    case 'GIVE_UP': {
      if (!canAct(state)) return state;
      const list = activeList(state);
      const entry = list.entries[currentIndex(list)];
      if (!entry) return state;
      const next = updateEntry(state, (e) => ({ ...e, status: 'gaveUp', revealed: e.revealed.map(() => true) }));
      return emit(stopClock({ ...next, shown: { kind: 'gaveUp', movieId: entry.movieId } }), 'gave-up');
    }

    case 'CONTINUE':
      if (state.phase !== 'playing' || state.shown == null) return state;
      return passTurn(state, action.now);

    case 'TIME_UP': {
      // Ignore a timer from before anything newer happened.
      if (!canAct(state) || action.clockId !== state.clockId || !isTimeUp(state.clock, action.now)) return state;
      const team = state.teams[state.activeTeam];
      return emit(passTurn(stopClock(state), action.now), 'timeout', { teamName: team.name });
    }

    case 'END_GAME':
      return state.phase === 'playing' ? stopClock({ ...state, phase: 'finished', shown: null }) : state;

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
  if (!Array.isArray(s.lists) || !Array.isArray(s.recentIds) || !s.clock || typeof s.clockId !== 'number') return false;
  if (s.phase === 'playing') {
    return (
      s.lists.length === s.teams.length &&
      s.lists.every((l) => l.entries.every((e) => byId.has(e.movieId) && e.revealed.length === lettersById(e.movieId).length))
    );
  }
  return true;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
