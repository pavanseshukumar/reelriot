/**
 * Guess the Telugu Song (spec §3.7): hangman for film-song titles. Every team gets its
 * own hidden title each round (pattern B), with the movie, year and composer as clues.
 * Call letters or type the whole title. 3 lives: a missed letter, a wrong title, or
 * 15 s without acting costs one. Losing the last life gives a last chance: letters
 * lock, and one title guess decides the song.
 */
import { filmSongs, songs, type FilmSong, type Song } from '../../data';
import { isTimeUp, pauseClock, readyClock, restoreClock, resumeClock, startClock, type Clock } from '../../lib/clock';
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

export const LIVES = 3;
export const IDLE_SECONDS = 15;
export const MAX_POINTS = 100;
export const LETTER_COST = 10;
export const MIN_POINTS = 10;
const MAX_WRONG = 12;
export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export type Settings = { mode: Mode; rounds: Rounds };

/* ---------- songs ---------- */

const byId = new Map(songs.map((s) => [s.id, s]));
const songIds = songs.map((s) => s.id);
export const songById = (id: string | null | undefined): Song | null => (id ? (byId.get(id) ?? null) : null);
export const songCount = songIds.length;

const stripAccents = (t: string) => t.normalize('NFKD').replace(/[̀-ͯ]/g, '');
/** Uppercase title as shown: letters get blanked, everything else stays visible. */
export const displayTitle = (title: string) => stripAccents(title).toUpperCase();
export const isLetter = (ch: string) => ch >= 'A' && ch <= 'Z';
export const lettersIn = (title: string) => new Set(displayTitle(title).split('').filter(isLetter));

/** Case-insensitive, ignoring punctuation and extra spaces, against the title and aliases. */
const titleKey = (t: string) => stripAccents(t).toLowerCase().replace(/[^a-z0-9]/g, '');
export const matchesTitle = (song: Song, guess: string) => {
  const g = titleKey(guess);
  return !!g && [song.title, ...song.aliases].some((t) => titleKey(t) === g);
};

const words = (t: string) => new Set(stripAccents(t).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
/** The movie clue is hidden when it shares a word of 3+ letters with the title ("Dookudu" for "Nee Dookudu"). */
export function movieGivesItAway(song: Song) {
  const tw = words(song.title);
  return [...words(song.movie)].some((w) => tw.has(w));
}

/** iTunes details (artwork, singers, listen link) for the reveal, when the snapshot has the track. */
const filmSongByKey = new Map(filmSongs.map((f) => [`${titleKey(f.title)}|${titleKey(f.movie)}`, f]));
export const itunesFor = (song: Song): FilmSong | null => filmSongByKey.get(`${titleKey(song.title)}|${titleKey(song.movie)}`) ?? null;

/* ---------- state ---------- */

export type SongRecord = {
  round: number;
  teamId: string;
  songId: string;
  solved: boolean;
  points: number;
  /** How it ended: typed the title, uncovered every letter, ran out, or the host revealed it. */
  how: 'typed' | 'letters' | 'failed' | 'revealed';
};

export type State = {
  version: typeof VERSION;
  phase: Phase;
  settings: Settings;
  teams: Team[];
  turn: number;
  songId: string | null;
  called: string[];
  lives: number;
  lastChance: boolean;
  wrongTitles: string[];
  /** The 15 s "do something" timer, restarted after every action. */
  clock: Clock;
  /** Bumped on every restart; TIME_UP must carry the id it was started from. */
  clockId: number;
  result: SongRecord | null;
  history: SongRecord[];
  usedIds: string[];
  seq: number;
  lastEvent: GameEvent | null;
};

export type Action =
  | { type: 'START_GAME'; mode: Mode; names: string[]; rounds: Rounds; seed: number }
  | { type: 'START_TURN'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'CALL'; letter: string; now: number }
  | { type: 'GUESS_TITLE'; text: string; now: number }
  | { type: 'TIME_UP'; now: number; clockId: number }
  | { type: 'REVEAL' }
  | { type: 'NEXT'; seed: number }
  | { type: 'END_GAME' }
  | { type: 'NEW_GAME' };

export const activeTeamIndex = (s: Pick<State, 'turn' | 'teams'>) => s.turn % Math.max(1, s.teams.length);
export const roundOf = (s: Pick<State, 'turn' | 'teams'>) => Math.floor(s.turn / Math.max(1, s.teams.length)) + 1;
const IDLE_MS = IDLE_SECONDS * 1000;

/** max(10, 100 − 10 × letters called). Every letter counts, hit or miss. */
export const worth = (s: Pick<State, 'called'>) => Math.max(MIN_POINTS, MAX_POINTS - LETTER_COST * s.called.length);

export function isRevealed(s: Pick<State, 'called'>, song: Song) {
  return [...lettersIn(song.title)].every((l) => s.called.includes(l));
}

export function createInitialState(): State {
  return {
    version: VERSION,
    phase: 'setup',
    settings: { mode: 'teams', rounds: 3 },
    teams: makeTeams('teams', []),
    turn: 0,
    songId: null,
    called: [],
    lives: LIVES,
    lastChance: false,
    wrongTitles: [],
    clock: readyClock(IDLE_MS),
    clockId: 0,
    result: null,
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
    called: [],
    lives: LIVES,
    lastChance: false,
    wrongTitles: [],
    clock: readyClock(IDLE_MS),
    result: null,
  };
  return draw.recycled ? emit(next, 'movies-recycled') : next;
}

const restart = (state: State, now: number): State => ({
  ...state,
  clock: startClock(readyClock(IDLE_MS), now),
  clockId: state.clockId + 1,
});
const stopClock = (state: State): State => ({ ...state, clock: { ...state.clock, status: 'paused', endsAt: null } });
const canAct = (s: State) => s.phase === 'playing' && s.clock.status === 'running';

function finish(state: State, how: SongRecord['how']): State {
  const team = state.teams[activeTeamIndex(state)];
  const solved = how === 'typed' || how === 'letters';
  const points = solved ? worth(state) : 0;
  const result: SongRecord = { round: roundOf(state), teamId: team.id, songId: state.songId ?? '', solved, points, how };
  const next = stopClock({
    ...state,
    phase: 'roundOver',
    result,
    teams: award(state.teams, team.id, points),
    history: [...state.history, result],
  });
  return emit(next, solved ? 'solved' : how === 'revealed' ? 'revealed' : 'failed', { points, teamName: team.name });
}

/** Lose a life; the last one opens the last chance. In the last chance, a miss ends the song. */
function loseLife(state: State, now: number, cause: string, extra: Record<string, unknown> = {}): State {
  if (state.lastChance) return finish(state, 'failed');
  const lives = state.lives - 1;
  const next = restart({ ...state, lives, lastChance: lives <= 0 }, now);
  return emit(next, lives <= 0 ? 'last-chance' : cause, { lives, ...extra });
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'START_GAME': {
      if (!songIds.length) return emit(state, 'no-songs');
      const settings: Settings = { mode: action.mode, rounds: cleanRounds(action.rounds) };
      return dealTurn({ ...state, settings, teams: makeTeams(action.mode, action.names), history: [], songId: null }, action.seed, 0);
    }

    case 'START_TURN':
      if (state.phase !== 'playing' || state.clock.status !== 'ready') return state;
      return restart(state, action.now);

    case 'PAUSE':
      return state.phase === 'playing' ? { ...state, clock: pauseClock(state.clock, action.now) } : state;

    case 'RESUME':
      return state.phase === 'playing' ? { ...state, clock: resumeClock(state.clock, action.now) } : state;

    case 'CALL': {
      const letter = action.letter.toUpperCase();
      const song = songById(state.songId);
      // Letters lock in the last chance.
      if (!canAct(state) || !song || state.lastChance || !isLetter(letter) || letter.length !== 1) return state;
      if (state.called.includes(letter)) return state;
      const called = [...state.called, letter];
      const next = { ...state, called };
      if (!lettersIn(song.title).has(letter)) return loseLife(next, action.now, 'miss', { letter });
      if (isRevealed(next, song)) return finish(next, 'letters');
      return emit(restart(next, action.now), 'hit', { letter });
    }

    case 'GUESS_TITLE': {
      const text = action.text.trim();
      const song = songById(state.songId);
      if (!canAct(state) || !song || !text) return state;
      if (matchesTitle(song, text)) return finish(state, 'typed');
      const wrongTitles = [text, ...state.wrongTitles.filter((w) => titleKey(w) !== titleKey(text))].slice(0, MAX_WRONG);
      return loseLife({ ...state, wrongTitles }, action.now, 'wrong-title', { guess: text });
    }

    case 'TIME_UP':
      // Ignore a timer from before anything newer happened.
      if (!canAct(state) || action.clockId !== state.clockId || !isTimeUp(state.clock, action.now)) return state;
      return loseLife(state, action.now, 'idle');

    case 'REVEAL':
      return state.phase === 'playing' ? finish(state, 'revealed') : state;

    case 'NEXT': {
      if (state.phase !== 'roundOver') return state;
      if (roundsDone(state.settings.rounds, (state.turn + 1) / state.teams.length)) return emit({ ...state, phase: 'finished' }, 'game-over');
      return dealTurn(state, action.seed, state.turn + 1);
    }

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
  if (!Array.isArray(s.called) || !Array.isArray(s.wrongTitles) || !Array.isArray(s.history) || !Array.isArray(s.usedIds)) return false;
  if (!s.clock || typeof s.clockId !== 'number' || typeof s.lives !== 'number') return false;
  return s.phase === 'setup' || s.phase === 'finished' || songById(s.songId) != null;
}

export const restore = (state: State, now: number): State => ({ ...state, clock: restoreClock(state.clock, now) });
