/**
 * Music Director and Name the Singer (spec §3.9, §3.10): one engine, two quizzes.
 * Listen only: no song name, no movie until the team answers. Pick the right
 * composer (or the first playback singer) from four. The clock starts when the
 * team presses play, and the worth slides from 100 to 50. One pick only.
 * Turn pattern B: every team gets one question per round.
 */
import { filmSongs, type FilmSong } from '../../data';
import { elapsedFraction, isTimeUp, isWithinTime, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
import { award, emit, PHASES, type Phase } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { mulberry32, seedFrom, shuffle } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';

export const VERSION = 1;
export type Kind = 'director' | 'singer';
export const TURN_OPTIONS = [15, 20, 30] as const;
/** The standard choices on the setup screen (∞ and Custom sit beside them). */
export const ROUND_OPTIONS = [3, 5, 8] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];
/** A round count, or 0 for endless (see lib/rounds). */
export type Rounds = number;

export const START_WORTH = 100;
export const END_WORTH = 50;
const STEP = 5;
const RECENT_LIMIT = 200;
/** Clips that won't load: after this many in one game, stop swapping on our own. */
export const MAX_FAILED = 8;

export type Settings = { mode: Mode; rounds: Rounds; turnSeconds: TurnSeconds };

/* ---------- answers and options ---------- */

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Words of 3+ letters, to keep "M. M. Keeravani" and "M. M. Srilekha" apart but catch overlaps. */
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
const sharesWord = (a: string, b: string) => {
  const wa = words(a);
  return [...words(b)].some((w) => wa.has(w));
};

const counts = (values: string[]) => {
  const map = new Map<string, { name: string; n: number }>();
  for (const v of values) {
    const k = key(v);
    if (!k) continue;
    map.set(k, { name: map.get(k)?.name ?? v, n: (map.get(k)?.n ?? 0) + 1 });
  }
  return map;
};

/** Composers (or singers) with at least 2 songs make believable wrong options. */
const composerCounts = counts(filmSongs.map((s) => s.composer));
const singerCounts = counts(filmSongs.map((s) => s.singers[0] ?? ''));
const regulars = (map: Map<string, { name: string; n: number }>) => [...map.values()].filter((v) => v.n >= 2).map((v) => v.name);
const composerOptions = regulars(composerCounts);
const singerOptions = regulars(singerCounts);

export function answerOf(song: FilmSong, kind: Kind): string | null {
  const a = kind === 'director' ? song.composer : song.singers[0];
  return a && key(a) ? a : null;
}

const pools: Record<Kind, FilmSong[]> = {
  director: filmSongs.filter((s) => answerOf(s, 'director') != null),
  // Skip songs whose credit is only the composer, a chorus or nothing.
  singer: filmSongs.filter((s) => answerOf(s, 'singer') != null),
};
const byId = new Map(filmSongs.map((s) => [s.id, s]));
export const songById = (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);
export const poolSize = (kind: Kind) => pools[kind].length;

/**
 * Three wrong options plus the answer, shuffled. Wrong options never share a word
 * with the answer (or, for singers, with anyone credited on the song).
 */
export function buildOptions(song: FilmSong, kind: Kind, rand: () => number): { answer: string; options: string[] } | null {
  const answer = answerOf(song, kind);
  if (!answer) return null;
  const real = kind === 'singer' ? [...song.singers, song.composer] : [answer];
  const candidates = (kind === 'director' ? composerOptions : singerOptions).filter(
    (o) => key(o) !== key(answer) && !real.some((r) => sharesWord(o, r)),
  );
  const wrong: string[] = [];
  for (const o of shuffle(candidates, rand)) {
    if (wrong.some((w) => sharesWord(w, o))) continue;
    wrong.push(o);
    if (wrong.length === 3) break;
  }
  if (wrong.length < 3) return null;
  return { answer, options: shuffle([answer, ...wrong], rand) };
}

/* ---------- state ---------- */

export type QuizRecord = {
  round: number;
  teamId: string;
  songId: string;
  answer: string;
  picked: string | null;
  correct: boolean;
  points: number;
};

export type State = {
  version: typeof VERSION;
  kind: Kind;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  /** Turn count across the game: team = turn % teams, round = turn / teams + 1. */
  turn: number;
  songId: string | null;
  answer: string;
  options: string[];
  picked: string | null;
  clock: Clock;
  result: QuizRecord | null;
  history: QuizRecord[];
  recentIds: string[];
  failedIds: string[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; rounds: Rounds; turnSeconds: TurnSeconds; seed: number }
  /** The team pressed play: the clock starts. */
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'PICK'; option: string; now: number }
  | { type: 'TIME_UP'; now: number }
  /** Before the turn starts: the item failed to load, so deal another and skip it for the game. */
  | { type: 'SWAP_SONG'; seed: number; failed: true }
  | { type: 'NEXT'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

export const activeTeamIndex = (s: Pick<State, 'turn' | 'teams'>) => s.turn % Math.max(1, s.teams.length);
export const roundOf = (s: Pick<State, 'turn' | 'teams'>) => Math.floor(s.turn / Math.max(1, s.teams.length)) + 1;
const turnMs = (s: Settings) => s.turnSeconds * 1000;

/** Slides from 100 to 50 across the timer, in steps of 5. */
export function currentWorth(state: Pick<State, 'clock'>, now: number) {
  const slide = START_WORTH - (START_WORTH - END_WORTH) * elapsedFraction(state.clock, now);
  return Math.max(END_WORTH, Math.round(slide / STEP) * STEP);
}

export function createInitialState(kind: Kind): State {
  const settings: Settings = { mode: 'teams', rounds: 5, turnSeconds: 20 };
  return {
    version: VERSION,
    kind,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []),
    turn: 0,
    songId: null,
    answer: '',
    options: [],
    picked: null,
    clock: readyClock(turnMs(settings)),
    result: null,
    history: [],
    recentIds: [],
    failedIds: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealTurn(state: State, seed: number, turn: number): State {
  const rand = mulberry32(seedFrom(seed));
  const all = pools[state.kind].filter((s) => !state.failedIds.includes(s.id) && s.id !== state.songId);
  const fresh = all.filter((s) => !state.recentIds.includes(s.id));
  for (const song of shuffle(fresh.length ? fresh : all, rand)) {
    const built = buildOptions(song, state.kind, rand);
    if (!built) continue;
    return {
      ...state,
      phase: 'playing',
      turn,
      songId: song.id,
      answer: built.answer,
      options: built.options,
      picked: null,
      result: null,
      clock: readyClock(turnMs(state.settings)),
      recentIds: [...state.recentIds.filter((id) => id !== song.id), song.id].slice(-RECENT_LIMIT),
    };
  }
  return emit({ ...state, phase: 'finished' }, 'no-songs');
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });

function answer(state: State, picked: string | null, now: number): State {
  const team = state.teams[activeTeamIndex(state)];
  const correct = picked != null && key(picked) === key(state.answer);
  const points = correct ? currentWorth(state, Math.min(now, state.clock.endsAt ?? now)) : 0;
  const result: QuizRecord = { round: roundOf(state), teamId: team.id, songId: state.songId ?? '', answer: state.answer, picked, correct, points };
  const next = stopClock({
    ...state,
    phase: 'roundOver',
    picked,
    result,
    teams: award(state.teams, team.id, points),
    history: [...state.history, result],
  });
  return emit(next, picked == null ? 'timeout' : correct ? 'right' : 'wrong-pick', { points, answer: state.answer });
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (!pools[state.kind].length) return emit(state, 'no-songs');
      const settings: Settings = { mode: action.mode, rounds: cleanRounds(action.rounds), turnSeconds: action.turnSeconds };
      const base: State = { ...state, settings, teams: makeTeams(action.mode, action.names), history: [], songId: null };
      return dealTurn(base, action.seed, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'PICK':
      if (state.phase !== 'playing' || !isWithinTime(state.clock, action.now) || !state.options.includes(action.option)) return state;
      return answer(state, action.option, action.now);

    case 'TIME_UP':
      if (state.phase !== 'playing' || !isTimeUp(state.clock, action.now)) return state;
      return answer(state, null, action.now);

    case 'SWAP_SONG': {
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      const failedIds =
        action.failed && state.songId ? [...state.failedIds.filter((id) => id !== state.songId), state.songId] : state.failedIds;
      return emit(dealTurn({ ...state, failedIds }, action.seed, state.turn), 'song-failed');
    }

    case 'NEXT': {
      if (state.phase !== 'roundOver') return state;
      if (roundsDone(state.settings.rounds, (state.turn + 1) / state.teams.length)) return emit({ ...state, phase: 'finished' }, 'game-over');
      return dealTurn(state, action.seed, state.turn + 1);
    }

    case 'END_GAME':
      return state.phase === 'playing' || state.phase === 'roundOver' ? stopClock({ ...state, phase: 'finished' }) : state;

    case 'NEW_GAME':
      return {
        ...createInitialState(state.kind),
        settings: state.settings,
        teams: state.teams.map((t) => ({ ...t, score: 0 })),
        recentIds: state.recentIds,
        seq: state.seq,
      };
  }
}

export function validate(value: unknown): value is State {
  const s = value as State;
  if (!s || s.version !== VERSION || (s.kind !== 'director' && s.kind !== 'singer') || !PHASES.includes(s.phase)) return false;
  if (!Array.isArray(s.teams) || !s.teams.length || !Array.isArray(s.options) || !Array.isArray(s.history)) return false;
  if (!Array.isArray(s.recentIds) || !Array.isArray(s.failedIds) || !s.clock || typeof s.turn !== 'number') return false;
  return s.phase === 'setup' || s.phase === 'finished' || songById(s.songId) != null;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
