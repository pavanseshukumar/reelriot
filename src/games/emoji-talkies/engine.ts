/**
 * Emoji Talkies: a movie told in 2–6 emoji stickers. Type the title.
 * Turn pattern A: one puzzle per round; if the starting team runs out of time
 * the next team gets ONE steal at half time and half points.
 */
import { emojiMovies, type EmojiMovie } from '../../data';
import { canBuyClue, type ClueKey } from '../../lib/clues';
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
import type { GameEvent } from '../../lib/persist';
import { drawWithoutRepeat } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';
import { isExactTitle, isGuessCorrect, titleKey } from '../../lib/title-match';

export const VERSION = 1;
export const TURN_OPTIONS = [30, 45, 60] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

export const START_WORTH = 100;
export const END_WORTH = 40;
export const CLUE_COST = 20;
export const MIN_POINTS = 10;
const STEP = 5;
const MAX_WRONG = 12;

export type Phase = 'setup' | 'playing' | 'roundOver' | 'finished';
export type Outcome = 'solved' | 'unsolved' | 'revealed';
export type Settings = { mode: Mode; turnSeconds: TurnSeconds };

export type RoundRecord = {
  round: number;
  puzzleId: string;
  title: string;
  outcome: Outcome;
  teamId: string | null;
  points: number;
  steal: boolean;
};

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  round: number;
  startTeam: number;
  activeTeam: number;
  steal: boolean;
  puzzleId: string | null;
  clock: Clock;
  clues: ClueKey[];
  wrong: string[];
  usedIds: string[];
  result: RoundRecord | null;
  history: RoundRecord[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; turnSeconds: TurnSeconds; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'GUESS'; text: string; now: number }
  | { type: 'BUY_CLUE'; clue: ClueKey }
  | { type: 'TIME_UP'; now: number }
  | { type: 'GIVE_UP' }
  | { type: 'SKIP_PUZZLE'; seed: number }
  | { type: 'NEXT_ROUND'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

const deck = emojiMovies;
const deckIds = deck.map((m) => m.id);

export function puzzleById(id: string | null | undefined): EmojiMovie | null {
  return deck.find((m) => m.id === id) ?? null;
}

const turnMs = (s: Settings, steal: boolean) => (steal ? Math.ceil(s.turnSeconds / 2) : s.turnSeconds) * 1000;

export function createInitialState(): State {
  const settings: Settings = { mode: 'teams', turnSeconds: 45 };
  return {
    version: VERSION,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []).slice(0, 2),
    round: 0,
    startTeam: 0,
    activeTeam: 0,
    steal: false,
    puzzleId: null,
    clock: readyClock(turnMs(settings, false)),
    clues: [],
    wrong: [],
    usedIds: [],
    result: null,
    history: [],
    seq: 0,
    lastEvent: null,
  };
}

/** Worth slides from 100 to 40 across the turn in steps of 5; a steal is halved (50 → 20). */
export function currentPoints(state: State, now: number) {
  const slide = START_WORTH - (START_WORTH - END_WORTH) * elapsedFraction(state.clock, now);
  let points = slide - state.clues.length * CLUE_COST;
  if (state.steal) points /= 2;
  return Math.max(MIN_POINTS, Math.round(points / STEP) * STEP);
}

function emit(state: State, type: string, extra: Record<string, unknown> = {}): State {
  const seq = state.seq + 1;
  return { ...state, seq, lastEvent: { seq, type, ...extra } };
}

function dealRound(state: State, seed: number, round: number, startTeam: number): State {
  const draw = drawWithoutRepeat(deckIds, state.usedIds, seed, state.puzzleId);
  const next: State = {
    ...state,
    phase: 'playing',
    round,
    startTeam,
    activeTeam: startTeam,
    steal: false,
    puzzleId: draw.id,
    usedIds: draw.usedIds,
    clock: readyClock(turnMs(state.settings, false)),
    clues: [],
    wrong: [],
    result: null,
  };
  return draw.recycled ? emit(next, 'movies-recycled') : next;
}

function finishRound(state: State, outcome: Outcome, points: number): State {
  const puzzle = puzzleById(state.puzzleId);
  const team = outcome === 'solved' ? state.teams[state.activeTeam] : null;
  const record: RoundRecord = {
    round: state.round,
    puzzleId: state.puzzleId ?? '',
    title: puzzle?.title ?? '',
    outcome,
    teamId: team?.id ?? null,
    points,
    steal: state.steal,
  };
  return {
    ...state,
    phase: 'roundOver',
    clock: { ...state.clock, status: 'paused', endsAt: null },
    teams: team ? state.teams.map((t) => (t.id === team.id ? { ...t, score: t.score + points } : t)) : state.teams,
    result: record,
    history: [...state.history, record],
  };
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (deckIds.length === 0) return emit(state, 'no-puzzles');
      const settings: Settings = { mode: action.mode, turnSeconds: action.turnSeconds };
      const base: State = { ...state, settings, teams: makeTeams(action.mode, action.names), history: [], puzzleId: null };
      return dealRound(base, action.seed, 1, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      if (state.phase !== 'playing') return state;
      return { ...state, clock: pauseClock(state.clock, action.now) };

    case 'RESUME':
      if (state.phase !== 'playing') return state;
      return { ...state, clock: resumeClock(state.clock, action.now) };

    case 'BUY_CLUE': {
      if (state.phase !== 'playing' || state.clock.status === 'ready') return state;
      if (!canBuyClue(puzzleById(state.puzzleId), state.clues, action.clue)) return state;
      return { ...state, clues: [...state.clues, action.clue] };
    }

    case 'GUESS': {
      const text = action.text.trim();
      if (state.phase !== 'playing' || !text || !isWithinTime(state.clock, action.now)) return state;
      const puzzle = puzzleById(state.puzzleId);
      if (puzzle && (isExactTitle(puzzle, text) || isGuessCorrect(puzzle, text))) {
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
        const next: State = {
          ...state,
          activeTeam,
          steal: true,
          clues: [], // clues the first team bought don't count against the stealing team
          clock: readyClock(turnMs(state.settings, true)),
        };
        return emit(next, 'timeout-steal', { teamName: state.teams[activeTeam].name });
      }
      return emit(finishRound(state, 'unsolved', 0), 'timeout');
    }

    case 'GIVE_UP':
      if (state.phase !== 'playing') return state;
      return emit(finishRound(state, 'revealed', 0), 'revealed');

    case 'SKIP_PUZZLE': {
      if (state.phase !== 'playing' || state.clock.status !== 'ready' || state.steal) return state;
      // The skipped puzzle stays in usedIds, so it won't come straight back.
      return emit(dealRound(state, action.seed, state.round, state.startTeam), 'skipped');
    }

    case 'NEXT_ROUND': {
      if (state.phase !== 'roundOver') return state;
      const startTeam = (state.startTeam + 1) % state.teams.length;
      return dealRound(state, action.seed, state.round + 1, startTeam);
    }

    case 'END_GAME':
      if (state.phase !== 'playing' && state.phase !== 'roundOver') return state;
      return { ...state, phase: 'finished', clock: { ...state.clock, status: 'paused', endsAt: null } };

    case 'NEW_GAME':
      // Keep team names and the used-puzzle list; reset scores.
      return {
        ...createInitialState(),
        settings: state.settings,
        teams: state.teams.map((t) => ({ ...t, score: 0 })),
        usedIds: state.usedIds,
        puzzleId: state.puzzleId,
        seq: state.seq,
      };
  }
}

export function validate(value: unknown): value is State {
  const s = value as State;
  return (
    !!s &&
    s.version === VERSION &&
    ['setup', 'playing', 'roundOver', 'finished'].includes(s.phase) &&
    Array.isArray(s.teams) &&
    s.teams.length > 0 &&
    Array.isArray(s.usedIds) &&
    Array.isArray(s.history) &&
    !!s.clock &&
    typeof s.clock.durationMs === 'number' &&
    (s.phase === 'setup' || s.phase === 'finished' || puzzleById(s.puzzleId) != null)
  );
}

export function restore(state: State, now: number): State {
  return { ...state, clock: restoreClock(state.clock, now) };
}
