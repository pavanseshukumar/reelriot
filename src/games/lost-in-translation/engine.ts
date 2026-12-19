/**
 * Lost in Translation: a Telugu movie title, translated literally into English
 * ("Great Warrior"). The team says the Telugu title out loud; nobody types. The host
 * reveals it and taps whether they got it. Translations come from the films' English
 * Wikipedia articles (scripts/snapshot-translations.mjs).
 * Turn pattern B: every team gets its own title each round. Each clue costs 20.
 * When time runs out the title is revealed for judging, so a buzzer-beater still counts.
 */
import translationPool from '../../data/translation-pool.json';
import { pauseClock, readyClock, restoreClock, resumeClock, startClock, isTimeUp, type Clock } from '../../lib/clock';
import { canBuyClue, type ClueKey } from '../../lib/clues';
import { award, emit, PHASES, type Phase } from '../../lib/game';
import type { GameEvent } from '../../lib/persist';
import { cleanRounds, roundsDone } from '../../lib/rounds';
import { drawWithoutRepeat } from '../../lib/random';
import { makeTeams, type Mode, type Team } from '../../lib/teams';

export const VERSION = 1;
/** The standard choices on the setup screen (∞ and Custom sit beside them). */
export const ROUND_OPTIONS = [3, 5, 8] as const;
/** A round count, or 0 for endless (see lib/rounds). */
export type Rounds = number;
export const TURN_OPTIONS = [15, 20, 30] as const;
export type TurnSeconds = (typeof TURN_OPTIONS)[number];

export const MAX_POINTS = 100;
export const CLUE_COST = 20;
export const MIN_POINTS = 10;
const MIN_LINKS = 3;

export type Settings = { mode: Mode; rounds: Rounds; turnSeconds: TurnSeconds };

export type Translated = {
  id: string;
  title: string;
  year: number;
  aliases?: string[];
  links: number;
  translation: string;
  lead?: string;
  director?: string;
  music?: string;
};

const titles = (translationPool as { movies: Translated[] }).movies.filter((m) => m.links >= MIN_LINKS);
const byId = new Map(titles.map((m) => [m.id, m]));
const titleIds = titles.map((m) => m.id);
export const titleById = (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);
export const titleCount = titleIds.length;

export type TitleRecord = { round: number; teamId: string; itemId: string; correct: boolean; points: number };

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  turn: number;
  itemId: string | null;
  clues: ClueKey[];
  /** The Telugu title is showing and the host is judging. */
  revealed: boolean;
  clock: Clock;
  history: TitleRecord[];
  usedIds: string[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; rounds: Rounds; turnSeconds: TurnSeconds; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'BUY_CLUE'; clue: ClueKey }
  | { type: 'REVEAL' }
  | { type: 'TIME_UP'; now: number }
  | { type: 'JUDGE'; correct: boolean; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

export const activeTeamIndex = (s: Pick<State, 'turn' | 'teams'>) => s.turn % Math.max(1, s.teams.length);
export const roundOf = (s: Pick<State, 'turn' | 'teams'>) => Math.floor(s.turn / Math.max(1, s.teams.length)) + 1;
const turnMs = (s: Settings) => s.turnSeconds * 1000;

/** max(10, 100 − 20 per clue). */
export const worth = (s: Pick<State, 'clues'>) => Math.max(MIN_POINTS, MAX_POINTS - CLUE_COST * s.clues.length);

export function createInitialState(): State {
  const settings: Settings = { mode: 'teams', rounds: 5, turnSeconds: 20 };
  return {
    version: VERSION,
    phase: 'setup',
    settings,
    teams: makeTeams('teams', []),
    turn: 0,
    itemId: null,
    clues: [],
    revealed: false,
    clock: readyClock(turnMs(settings)),
    history: [],
    usedIds: [],
    seq: 0,
    lastEvent: null,
  };
}

function dealTurn(state: State, seed: number, turn: number): State {
  const draw = drawWithoutRepeat(titleIds, state.usedIds, seed, state.itemId);
  if (!draw.id) return emit({ ...state, phase: 'finished' }, 'no-titles');
  const next: State = {
    ...state,
    phase: 'playing',
    turn,
    itemId: draw.id,
    usedIds: draw.usedIds,
    clues: [],
    revealed: false,
    clock: readyClock(turnMs(state.settings)),
  };
  return draw.recycled ? emit(next, 'movies-recycled') : next;
}

const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });
const live = (s: State) => s.phase === 'playing' && s.clock.status !== 'ready' && !s.revealed;

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (!titleIds.length) return emit(state, 'no-titles');
      const settings: Settings = { mode: action.mode, rounds: cleanRounds(action.rounds), turnSeconds: action.turnSeconds };
      return dealTurn({ ...state, settings, teams: makeTeams(action.mode, action.names), history: [], itemId: null }, action.seed, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return { ...state, clock: startClock(state.clock, action.now) };

    case 'PAUSE':
      return live(state) ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' && !state.revealed ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'BUY_CLUE':
      if (!live(state) || !canBuyClue(titleById(state.itemId), state.clues, action.clue)) return state;
      return emit({ ...state, clues: [...state.clues, action.clue] }, 'clue', { clue: action.clue });

    case 'REVEAL':
      return live(state) ? stopClock({ ...state, revealed: true }) : state;

    case 'TIME_UP':
      if (!live(state) || !isTimeUp(state.clock, action.now)) return state;
      return emit(stopClock({ ...state, revealed: true }), 'time-up-judge');

    case 'JUDGE': {
      if (state.phase !== 'playing' || !state.revealed) return state;
      const team = state.teams[activeTeamIndex(state)];
      const points = action.correct ? worth(state) : 0;
      const record: TitleRecord = { round: roundOf(state), teamId: team.id, itemId: state.itemId ?? '', correct: action.correct, points };
      const judged: State = { ...state, teams: award(state.teams, team.id, points), history: [...state.history, record] };
      const event = action.correct ? 'right' : 'missed';
      const extra = { teamName: team.name, points };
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
        itemId: state.itemId,
        seq: state.seq,
      };
  }
}

export function validate(value: unknown): value is State {
  const s = value as State;
  if (!s || s.version !== VERSION || !PHASES.includes(s.phase) || !Array.isArray(s.teams) || !s.teams.length) return false;
  if (!Array.isArray(s.usedIds) || !Array.isArray(s.history) || !Array.isArray(s.clues) || !s.clock) return false;
  return s.phase === 'setup' || s.phase === 'finished' || titleById(s.itemId) != null;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
