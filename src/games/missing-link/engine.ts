/**
 * Missing Link: three Telugu movies with one person in common. Name the person.
 * The hidden link is a lead actor (top 3 billed), a director or a music director with
 * at least three well-known films. Any person credited on all three films counts, so
 * a second, unplanned link is still a right answer.
 * Hints: what kind of link it is, then the person's initials. Turn pattern A with a
 * steal at half time and half points.
 */
import hotColdPool from '../../data/hotcold-pool.json';
import { isTimeUp, isWithinTime, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
import { award, emit, PHASES, stealSeconds, type Outcome, type Phase, type RoundRecord } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { drawWithoutRepeat, mulberry32, seedFrom, shuffle } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';
import { isGuessCorrect, titleKey } from '../../lib/title-match';

export const VERSION = 1;
export const TURN_OPTIONS = [30, 45, 60] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

export const MAX_POINTS = 100;
export const HINT_COST = 25;
export const MIN_POINTS = 10;
const MAX_WRONG = 12;
const MIN_LINKS = 3;
const MIN_YEAR = 1985;
/** Lead actors are the top 3 billed. */
const LEAD_SLOTS = 3;
/** The three films come from the person's 5 best-known (by Wikipedia language links). */
const PICK_FROM = 5;
const FAMOUS_LINKS = 5;

export type Role = 'actor' | 'director' | 'composer';
export type Hint = 'role' | 'initials';
export const HINTS: readonly Hint[] = ['role', 'initials'];
/** rounds: how many before the game ends; 0 = endless. */
export type Settings = { mode: Mode; turnSeconds: TurnSeconds; rounds: number };

/* ---------- people and films ---------- */

type PoolMovie = { id: string; title: string; year: number; links: number; d: string[]; c: string[]; m: string[]; billed?: boolean };
const pool = hotColdPool as unknown as { people: Record<string, string>; movies: PoolMovie[] };
export const personName = (id: string) => pool.people[id] ?? '';

const films = pool.movies.filter((m) => m.links >= MIN_LINKS && m.year >= MIN_YEAR);
const filmMap = new Map(films.map((m) => [m.id, m]));
export const filmById = (id: string) => filmMap.get(id) ?? null;

/** Everyone credited on a film, any role. */
const credits = (m: PoolMovie) => new Set([...m.c, ...m.d, ...m.m]);

/** Candidate links: person+role → their films (well-known ones, newest last). */
type Candidate = { id: string; person: string; role: Role; films: string[] };
function buildCandidates(): Candidate[] {
  const map = new Map<string, Candidate>();
  const add = (person: string, role: Role, film: string) => {
    const id = `${role}:${person}`;
    const c = map.get(id) ?? { id, person, role, films: [] };
    if (!c.films.includes(film)) c.films.push(film);
    map.set(id, c);
  };
  for (const m of films) {
    if (m.billed) m.c.slice(0, LEAD_SLOTS).forEach((p) => add(p, 'actor', m.id));
    m.d.forEach((p) => add(p, 'director', m.id));
    m.m.forEach((p) => add(p, 'composer', m.id));
  }
  // Well-known links only: keep each person's best-known films, and their third must be well known too.
  const links = (id: string) => filmMap.get(id)?.links ?? 0;
  return [...map.values()]
    .map((c) => ({ ...c, films: [...c.films].sort((a, b) => links(b) - links(a)).slice(0, PICK_FROM) }))
    .filter((c) => c.films.length >= 3 && links(c.films[2]) >= FAMOUS_LINKS && personName(c.person));
}
const candidates = buildCandidates();
const candidateById = new Map(candidates.map((c) => [c.id, c]));
const candidateIds = candidates.map((c) => c.id);
export const candidateCount = candidateIds.length;
/** Every playable link (role:person), for games built on the same people. */
export const linkIds: readonly string[] = candidateIds;
/** Well-known films (Odd One Out draws its odd film from these). */
export const famousFilmIds: readonly string[] = films.filter((m) => m.links >= FAMOUS_LINKS).map((m) => m.id);

export type Puzzle = { linkId: string; person: string; role: Role; films: string[] };

/** People credited on all of the films. */
export function commonPeople(filmIds: string[]): string[] {
  const sets = filmIds.map((id) => filmMap.get(id)).filter((m): m is PoolMovie => !!m).map(credits);
  if (sets.length !== filmIds.length || !sets.length) return [];
  return [...sets[0]].filter((p) => sets.every((s) => s.has(p)));
}

/** Pick 3 of the link's films; prefer sets where the link is the only person in common. */
export function makePuzzle(linkId: string, seed: number): Puzzle | null {
  const c = candidateById.get(linkId);
  if (!c) return null;
  const rand = mulberry32(seedFrom(seed));
  let best: string[] | null = null;
  for (let tries = 0; tries < 12; tries++) {
    const pick = shuffle(c.films, rand).slice(0, 3);
    if (!best) best = pick;
    if (commonPeople(pick).length === 1) {
      best = pick;
      break;
    }
  }
  const byYear = [...(best ?? [])].sort((a, b) => (filmMap.get(a)?.year ?? 0) - (filmMap.get(b)?.year ?? 0));
  return { linkId, person: c.person, role: c.role, films: byYear };
}

/** Name forms a team might type: full name, without initials ("S. S. Rajamouli" → "Rajamouli"), a long last or first name. */
export function nameForms(name: string): string[] {
  const words = name.replace(/\./g, '. ').split(/\s+/).filter(Boolean);
  const noInitials = words.filter((w) => w.replace(/\./g, '').length > 1);
  const forms = [name, noInitials.join(' ')];
  const last = noInitials[noInitials.length - 1];
  const first = noInitials[0];
  if (last && last.length >= 6) forms.push(last);
  if (first && first.length >= 6 && noInitials.length > 1) forms.push(first);
  return [...new Set(forms.filter((f) => titleKey(f).length >= 3))];
}

/** The person the guess names, among everyone credited on all three films. */
export function matchLink(puzzle: Puzzle, guess: string): string | null {
  const people = commonPeople(puzzle.films);
  // The planned link first, so a shared surname resolves to them.
  const ordered = [puzzle.person, ...people.filter((p) => p !== puzzle.person)];
  for (const p of ordered) {
    const [title, ...aliases] = nameForms(personName(p));
    if (title && isGuessCorrect({ title, aliases }, guess)) return p;
  }
  return null;
}

export const ROLE_LABEL: Record<Role, string> = { actor: 'an actor', director: 'a director', composer: 'a music director' };
export const initials = (name: string) =>
  name
    .split(/[\s.]+/)
    .filter(Boolean)
    .map((w) => `${w[0].toUpperCase()}.`)
    .join(' ');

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
  hints: Hint[];
  clock: Clock;
  wrong: string[];
  /** The person a solving team named (may differ from the planned link). */
  answeredBy: string | null;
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
  | { type: 'HINT'; hint: Hint }
  | { type: 'TIME_UP'; now: number }
  | { type: 'GIVE_UP' }
  | { type: 'NEXT_ROUND'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

const turnMs = (s: Settings, steal: boolean) => (steal ? stealSeconds(s.turnSeconds) : s.turnSeconds) * 1000;

/** max(10, 100 − 25 per hint), halved on a steal. */
export function currentPoints(state: Pick<State, 'hints' | 'steal'>) {
  const base = MAX_POINTS - HINT_COST * state.hints.length;
  return Math.max(MIN_POINTS, state.steal ? Math.round(base / 2) : base);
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
    puzzle: null,
    hints: [],
    clock: readyClock(turnMs(settings, false)),
    wrong: [],
    answeredBy: null,
    usedIds: [],
    history: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealRound(state: State, seed: number, round: number, startTeam: number): State {
  const draw = drawWithoutRepeat(candidateIds, state.usedIds, seed, state.puzzle?.linkId ?? null);
  const puzzle = draw.id ? makePuzzle(draw.id, (seed * 7919) % 1) : null;
  if (!puzzle) return emit({ ...state, phase: 'finished' }, 'no-puzzles');
  const next: State = {
    ...state,
    phase: 'playing',
    round,
    startTeam,
    activeTeam: startTeam,
    steal: false,
    puzzle,
    usedIds: draw.usedIds,
    hints: [],
    clock: readyClock(turnMs(state.settings, false)),
    wrong: [],
    answeredBy: null,
  };
  return draw.recycled ? emit(next, 'movies-recycled') : next;
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });
const live = (s: State) => s.phase === 'playing' && s.clock.status !== 'ready';

function finishRound(state: State, outcome: Outcome, points: number): State {
  const team = outcome === 'solved' ? state.teams[state.activeTeam] : null;
  const record: RoundRecord = {
    round: state.round,
    itemId: state.puzzle?.linkId ?? '',
    label: personName(state.answeredBy ?? state.puzzle?.person ?? ''),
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
      if (!candidateIds.length) return emit(state, 'no-puzzles');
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

    case 'HINT':
      // Hints come in order: the kind of link first, then the initials.
      if (!live(state) || state.hints.includes(action.hint) || HINTS[state.hints.length] !== action.hint) return state;
      return emit({ ...state, hints: [...state.hints, action.hint] }, 'hint', { hint: action.hint });

    case 'GUESS': {
      const text = action.text.trim();
      if (state.phase !== 'playing' || !state.puzzle || !text || !isWithinTime(state.clock, action.now)) return state;
      const who = matchLink(state.puzzle, text);
      if (who) {
        const points = currentPoints(state);
        const solved = finishRound({ ...state, answeredBy: who }, 'solved', points);
        return emit(solved, 'solved', { teamName: state.teams[state.activeTeam].name, points });
      }
      const k = titleKey(text);
      const wrong = [text, ...state.wrong.filter((w) => titleKey(w) !== k)].slice(0, MAX_WRONG);
      return emit({ ...state, wrong }, 'wrong', { guess: text });
    }

    case 'TIME_UP': {
      if (state.phase !== 'playing' || !isTimeUp(state.clock, action.now)) return state;
      if (state.settings.mode === 'teams' && !state.steal && state.teams.length > 1) {
        const activeTeam = (state.activeTeam + 1) % state.teams.length;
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
  if (!Array.isArray(s.usedIds) || !Array.isArray(s.history) || !Array.isArray(s.wrong) || !Array.isArray(s.hints)) return false;
  if (!s.clock) return false;
  if (s.phase === 'setup' || s.phase === 'finished') return true;
  return !!s.puzzle && s.puzzle.films.length === 3 && s.puzzle.films.every((id) => filmMap.has(id));
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
