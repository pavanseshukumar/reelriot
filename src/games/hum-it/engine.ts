/**
 * Hum It: one player sees a Telugu film song and hums it, no words. Their team shouts
 * guesses; the hummer judges. Naming the song scores 100, only the movie 50. If the team
 * misses, any other team that shouted the song first can be credited with a steal for 50.
 * Songs are the curated list (movie-games-data.json `songs`).
 * Turn pattern B: every team hums once per round. Same-room only, so not a party game.
 */
import { songs, type Song } from '../../data';
import { isTimeUp, isWithinTime, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
import { award, emit, PHASES, type Phase } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { drawWithoutRepeat } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';

export const VERSION = 1;
/** The standard choices on the setup screen (∞ and Custom sit beside them). */
export const ROUND_OPTIONS = [2, 3, 5] as const;
/** A round count, or 0 for endless (see lib/rounds). */
export type Rounds = number;
export const TURN_OPTIONS = [30, 45, 60] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

export const SONG_POINTS = 100;
export const MOVIE_POINTS = 50;
export const STEAL_POINTS = 50;

export type Settings = { mode: Mode; rounds: Rounds; turnSeconds: TurnSeconds };
/** song: the team named it; movie: only the movie; steal: another team named it; miss: nobody. */
export type Verdict = 'song' | 'movie' | 'steal' | 'miss';

const songMap = new Map(songs.map((s) => [s.id, s]));
const songIds = songs.map((s) => s.id);
export const songById = (id: string | null | undefined): Song | null => (id ? (songMap.get(id) ?? null) : null);
export const songCount = songIds.length;

export type HumRecord = { round: number; teamId: string; songId: string; verdict: Verdict; scorerId: string | null; points: number };

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  turn: number;
  songId: string | null;
  /** The hummer has looked at the song (the card stays face-down until then). */
  peeked: boolean;
  /** Time is up: the hummer only has to judge. */
  judging: boolean;
  clock: Clock;
  history: HumRecord[];
  usedIds: string[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; rounds: Rounds; turnSeconds: TurnSeconds; seed: number }
  | { type: 'PEEK' }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'TIME_UP'; now: number }
  | { type: 'JUDGE'; verdict: Verdict; stealTeamId?: string; seed: number; now: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

export const activeTeamIndex = (s: Pick<State, 'turn' | 'teams'>) => s.turn % Math.max(1, s.teams.length);
export const roundOf = (s: Pick<State, 'turn' | 'teams'>) => Math.floor(s.turn / Math.max(1, s.teams.length)) + 1;
const turnMs = (s: Settings) => s.turnSeconds * 1000;

export function createInitialState(): State {
  const settings: Settings = { mode: 'teams', rounds: 3, turnSeconds: 45 };
  return {
    version: VERSION,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []),
    turn: 0,
    songId: null,
    peeked: false,
    judging: false,
    clock: readyClock(turnMs(settings)),
    history: [],
    usedIds: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealTurn(state: State, seed: number, turn: number): State {
  const draw = drawWithoutRepeat(songIds, state.usedIds, seed, state.songId);
  if (!draw.id) return emit({ ...state, phase: 'finished' }, 'no-songs');
  const next: State = {
    ...state,
    phase: 'playing',
    turn,
    songId: draw.id,
    usedIds: draw.usedIds,
    peeked: false,
    judging: false,
    clock: readyClock(turnMs(state.settings)),
  };
  return draw.recycled ? emit(next, 'songs-recycled') : next;
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });
const running = (s: State) => s.phase === 'playing' && s.clock.status !== 'ready' && !s.judging;

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (!songIds.length) return emit(state, 'no-songs');
      const settings: Settings = { mode: action.mode, rounds: cleanRounds(action.rounds), turnSeconds: action.turnSeconds };
      return dealTurn({ ...state, settings, teams: makeTeams(action.mode, action.names), history: [], songId: null }, action.seed, 0);
    }

    case 'PEEK':
      return state.phase === 'playing' && state.clock.status === 'ready' ? { ...state, peeked: true } : state;

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready' || !state.peeked) return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return running(state) ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' && !state.judging ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'TIME_UP':
      if (!running(state) || !isTimeUp(state.clock, action.now)) return state;
      return emit(stopClock({ ...state, judging: true }), 'time-up-judge');

    case 'JUDGE': {
      if (state.phase !== 'playing' || state.clock.status === 'ready') return state;
      // While the clock runs, a right answer must come in time; after time-up the hummer judges freely.
      if (!state.judging && (action.verdict === 'song' || action.verdict === 'movie') && !isWithinTime(state.clock, action.now)) return state;
      const team = state.teams[activeTeamIndex(state)];
      const stealer = action.verdict === 'steal' ? state.teams.find((t) => t.id === action.stealTeamId && t.id !== team.id) : null;
      if (action.verdict === 'steal' && !stealer) return state;
      const points = action.verdict === 'song' ? SONG_POINTS : action.verdict === 'movie' ? MOVIE_POINTS : action.verdict === 'steal' ? STEAL_POINTS : 0;
      const scorerId = action.verdict === 'steal' ? stealer!.id : points > 0 ? team.id : null;
      const record: HumRecord = { round: roundOf(state), teamId: team.id, songId: state.songId ?? '', verdict: action.verdict, scorerId, points };
      const judged: State = stopClock({ ...state, teams: award(state.teams, scorerId, points), history: [...state.history, record] });
      const scorer = state.teams.find((t) => t.id === scorerId);
      const extra = { teamName: scorer?.name ?? team.name, points };
      const event = action.verdict === 'miss' ? 'missed' : action.verdict === 'steal' ? 'stolen' : 'right';
      if (roundsDone(state.settings.rounds, (state.turn + 1) / state.teams.length)) return emit({ ...judged, phase: 'finished' }, event, extra);
      return emit(dealTurn(judged, action.seed, state.turn + 1), event, extra);
    }

    case 'END_GAME':
      return state.phase === 'playing' ? stopClock({ ...state, phase: 'finished' }) : state;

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
  if (!Array.isArray(s.usedIds) || !Array.isArray(s.history) || !s.clock) return false;
  return s.phase === 'setup' || s.phase === 'finished' || songById(s.songId) != null;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
