/**
 * Tune In (spec §3.8): hear a 30 s soundtrack clip, play and pause it freely while
 * the turn clock runs, and name the movie. The less of the clip heard, the more it's worth.
 * Turn pattern A: a failed turn hands one steal to the next team; the clip restarts
 * for them and points are halved.
 */
import { filmSongs, type FilmSong } from '../../data';
import { isTimeUp, isWithinTime, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
import { award, emit, PHASES, stealSeconds, type Outcome, type Phase, type RoundRecord } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { drawWithoutRepeat } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';
import { isExactTitle, isGuessCorrect, titleKey, type Titled } from '../../lib/title-match';

export const VERSION = 1;
export const TURN_OPTIONS = [30, 45, 60] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

/** Furthest second heard → worth. */
export const HEARD_STEPS = [
  { upTo: 5, points: 100 },
  { upTo: 10, points: 75 },
  { upTo: 20, points: 50 },
  { upTo: Infinity, points: 25 },
] as const;
export const CLUE_COST = 15;
export const MIN_POINTS = 5;
/** Songs whose clip fails: after this many in one game, stop swapping on our own. */
export const MAX_FAILED = 8;
const MAX_WRONG = 12;
const MIN_LINKS = 4;

/** rounds: how many before the game ends; 0 = endless. */
export type Settings = { mode: Mode; turnSeconds: TurnSeconds; rounds: number };

/** Songs from well-known films only: the answer is the movie. */
const pool = filmSongs.filter((s) => s.links >= MIN_LINKS);
const byId = new Map(pool.map((s) => [s.id, s]));
const poolIds = pool.map((s) => s.id);
export const songById = (id: string | null | undefined): FilmSong | null => (id ? (byId.get(id) ?? null) : null);
export const songCount = poolIds.length;
const asMovie = (s: FilmSong): Titled => ({ title: s.movie, aliases: s.movieAliases });

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  round: number;
  startTeam: number;
  activeTeam: number;
  steal: boolean;
  songId: string | null;
  clock: Clock;
  /** Furthest whole second of the clip heard this turn. Only moves forward. */
  heard: number;
  clue: boolean;
  wrong: string[];
  usedIds: string[];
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
  | { type: 'HEARD'; seconds: number }
  | { type: 'GUESS'; text: string; now: number }
  | { type: 'BUY_CLUE' }
  | { type: 'TIME_UP'; now: number }
  | { type: 'GIVE_UP' }
  /** Before the turn starts: the item failed to load, so deal another and skip it for the game. */
  | { type: 'SWAP_SONG'; seed: number; failed: true }
  | { type: 'NEXT_ROUND'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

const turnMs = (s: Settings, steal: boolean) => (steal ? stealSeconds(s.turnSeconds) : s.turnSeconds) * 1000;

/** ≤5 s → 100, ≤10 → 75, ≤20 → 50, more → 25; the clue costs 15; a steal halves it. Never below 5. */
export function currentPoints(state: Pick<State, 'heard' | 'clue' | 'steal'>) {
  const base = HEARD_STEPS.find((s) => state.heard <= s.upTo)!.points - (state.clue ? CLUE_COST : 0);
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
    songId: null,
    clock: readyClock(turnMs(settings, false)),
    heard: 0,
    clue: false,
    wrong: [],
    usedIds: [],
    failedIds: [],
    history: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealRound(state: State, seed: number, round: number, startTeam: number): State {
  const ids = poolIds.filter((id) => !state.failedIds.includes(id));
  if (!ids.length) return emit({ ...state, phase: 'finished' }, 'no-songs');
  const draw = drawWithoutRepeat(ids, state.usedIds, seed, state.songId);
  const next: State = {
    ...state,
    phase: 'playing',
    round,
    startTeam,
    activeTeam: startTeam,
    steal: false,
    songId: draw.id,
    usedIds: draw.usedIds,
    clock: readyClock(turnMs(state.settings, false)),
    heard: 0,
    clue: false,
    wrong: [],
  };
  return draw.recycled ? emit(next, 'movies-recycled') : next;
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });

function finishRound(state: State, outcome: Outcome, points: number): State {
  const song = songById(state.songId);
  const team = outcome === 'solved' ? state.teams[state.activeTeam] : null;
  const record: RoundRecord = {
    round: state.round,
    itemId: state.songId ?? '',
    label: song?.movie ?? '',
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
      if (!poolIds.length) return emit(state, 'no-songs');
      const settings: Settings = { mode: action.mode, turnSeconds: action.turnSeconds, rounds: cleanRounds(action.rounds) };
      const base: State = { ...state, settings, teams: makeTeams(action.mode, action.names), history: [], songId: null };
      return dealRound(base, action.seed, 1, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'HEARD': {
      // Replaying the start never lowers it.
      const seconds = Math.floor(action.seconds);
      if (state.phase !== 'playing' || state.clock.status !== 'running' || !(seconds > state.heard)) return state;
      return { ...state, heard: seconds };
    }

    case 'BUY_CLUE':
      if (state.phase !== 'playing' || state.clock.status === 'ready' || state.clue) return state;
      return emit({ ...state, clue: true }, 'clue');

    case 'GUESS': {
      const text = action.text.trim();
      if (state.phase !== 'playing' || !text || !isWithinTime(state.clock, action.now)) return state;
      const song = songById(state.songId);
      if (song && (isExactTitle(asMovie(song), text) || isGuessCorrect(asMovie(song), text))) {
        const points = currentPoints(state);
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
          // The clip restarts for the stealing team, and the first team's clue doesn't count.
          { ...state, activeTeam, steal: true, heard: 0, clue: false, clock: readyClock(turnMs(state.settings, true)) },
          'timeout-steal',
          { teamName: state.teams[activeTeam].name },
        );
      }
      return emit(finishRound(state, 'unsolved', 0), 'timeout');
    }

    case 'GIVE_UP':
      return state.phase === 'playing' ? emit(finishRound(state, 'revealed', 0), 'revealed') : state;

    case 'SWAP_SONG': {
      if (state.phase !== 'playing' || state.clock.status !== 'ready' || state.steal) return state;
      const failedIds =
        action.failed && state.songId ? [...state.failedIds.filter((id) => id !== state.songId), state.songId] : state.failedIds;
      const next = dealRound({ ...state, failedIds }, action.seed, state.round, state.startTeam);
      return emit(next, 'song-failed');
    }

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
        songId: state.songId,
        seq: state.seq,
      };
  }
}

export function validate(value: unknown): value is State {
  const s = value as State;
  if (!s || s.version !== VERSION || !PHASES.includes(s.phase) || !Array.isArray(s.teams) || !s.teams.length) return false;
  if (!Array.isArray(s.usedIds) || !Array.isArray(s.failedIds) || !Array.isArray(s.history) || !Array.isArray(s.wrong)) return false;
  if (!s.clock || typeof s.heard !== 'number') return false;
  return s.phase === 'setup' || s.phase === 'finished' || songById(s.songId) != null;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
