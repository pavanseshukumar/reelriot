/**
 * The games a party can play. Every phone runs the game's own engine in solo mode, and the
 * host hands out one seed per round, so everyone gets the same puzzle at the same moment.
 * Each round is a fresh one-round game (NEW_GAME, then START_GAME with that round's seed),
 * so the phones never drift apart. What a player scores in that one round is what they
 * report to the room.
 */
import { puzzleById, type State as EmojiState } from '../games/emoji-talkies/engine';
import { movieById as castMovie, type State as CastState } from '../games/cast-call/engine';
import { songById as gtsSong, type State as GtsState } from '../games/guess-the-song/engine';
import type { State as HotColdState } from '../games/hot-and-cold/engine';
import { movieById as jumbleMovie, type State as JumbleState } from '../games/jumble-rumble/engine';
import { titleById, type State as LitState } from '../games/lost-in-translation/engine';
import type { State as LinkState } from '../games/missing-link/engine';
import type { State as QuizState } from '../games/music-quiz/engine';
import { filmById as oddFilm, personName } from '../games/missing-link/engine';
import type { State as OddState } from '../games/odd-one-out/engine';
import { movieById as plotMovie, type State as PlotState } from '../games/plot-call/engine';
import { SIZE_OPTIONS as FILL_SIZES, type State as FillState } from '../games/fill-the-film/engine';
import { posterById, type State as PosterState } from '../games/poster-puzzle/engine';
import {
  movieById as ladderMovie,
  SIZE_OPTIONS as LADDER_SIZES,
  sortedByYear,
  SPREADS,
  type State as LadderState,
} from '../games/release-ladder/engine';
import { songById as tuneSong, type State as TuneState } from '../games/tune-in/engine';

type Act = { type: string; [key: string]: unknown };
/** The bits of a game state the party needs: where the round is, and the solo score. */
export type PlayState = { phase: string; teams: { score: number }[] };

/** A choice the game offers in its own setup, which the host can make for the whole room too. */
export type PartyOption = {
  key: string;
  label: string;
  choices: readonly { value: string | number; label: string }[];
  default: string | number;
};
export type Options = Record<string, string | number>;

export type PartyGame = {
  /** The game's slug in the hub registry, which has its name and icon. */
  slug: string;
  /** Clock choices in seconds. Empty when the game sets its own pace. */
  times: readonly number[];
  defaultTime: number;
  /** Where the host's rounds count starts; they can pick any number from MIN_ROUNDS to MAX_ROUNDS. */
  defaultRounds: number;
  /** The longest a round can run, so the room never waits on a slow phone. */
  roundMs: (seconds: number) => number;
  /** The game's own setup choices beyond the clock, e.g. list size. */
  options?: PartyOption[];
  /** START_GAME's game-specific settings. */
  settings: (seconds: number, options: Options) => Record<string, unknown>;
  /** The answer to show between rounds, from a finished round's state. */
  answer: (state: unknown) => string | null;
  /** The round was cracked, so it races for the speed bonus. Defaults to scoring any points. */
  solved?: (state: unknown) => boolean;
  /** One line for the picker: how this game plays when everyone's on their own phone. */
  how: string;
};

/** The host picks any number of rounds in this range. */
export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 20;
export const clampRounds = (n: number) =>
  Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, Math.round(Number.isFinite(n) ? n : MIN_ROUNDS)));
const clocked = (seconds: number) => seconds * 1000;

/** In the hub's order. */
export const PARTY_GAMES: PartyGame[] = [
  {
    slug: 'emoji-talkies',
    times: [30, 45, 60],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => puzzleById((s as EmojiState).puzzleId)?.title ?? null,
    how: 'Same emojis for everyone. Type the title; quicker is worth more.',
  },
  {
    slug: 'jumble-rumble',
    times: [30, 45, 60, 90],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => jumbleMovie((s as JumbleState).movieId)?.title ?? null,
    how: 'Same scrambled title for everyone. One submit each.',
  },
  {
    slug: 'release-ladder',
    times: [30, 60, 90],
    defaultTime: 60,
    defaultRounds: 3,
    roundMs: clocked,
    options: [
      { key: 'size', label: 'Ladder size', choices: LADDER_SIZES.map((n) => ({ value: n, label: `${n} movies` })), default: 5 },
      {
        key: 'spread',
        label: 'Difficulty',
        choices: (Object.keys(SPREADS) as (keyof typeof SPREADS)[]).map((k) => ({
          value: k,
          label: `${k[0].toUpperCase()}${k.slice(1)} · ${SPREADS[k]}+ yr`,
        })),
        default: 'easy',
      },
    ],
    settings: (turnSeconds, o) => ({ turnSeconds, size: o.size ?? 5, spread: o.spread ?? 'easy' }),
    solved: (s) => !!(s as LadderState).result?.perfect,
    answer: (s) => {
      const first = sortedByYear((s as LadderState).ladder)[0];
      const m = first ? ladderMovie(first) : null;
      return m ? `Oldest: ${m.title} (${m.year})` : null;
    },
    how: 'Same movies for everyone. Sort them by release, then lock in.',
  },
  {
    slug: 'fill-the-film',
    times: [30, 45, 60],
    defaultTime: 30,
    defaultRounds: 1,
    roundMs: () => 150_000,
    options: [
      { key: 'size', label: 'List size', choices: FILL_SIZES.map((n) => ({ value: n, label: `${n} movies` })), default: 6 },
    ],
    settings: (turnSeconds, o) => ({ turnSeconds, size: o.size ?? 6 }),
    answer: () => null,
    solved: (s) => !!(s as FillState).lists?.[0]?.done,
    how: 'Same list of blanked titles for everyone. Clear as many as you can in 2½ minutes.',
  },
  {
    slug: 'guess-the-song',
    times: [],
    defaultTime: 0,
    defaultRounds: 3,
    roundMs: () => 120_000,
    settings: () => ({ rounds: 1 }),
    answer: (s) => {
      const song = gtsSong((s as GtsState).songId);
      return song ? `${song.title} · ${song.movie}` : null;
    },
    how: 'Same hidden song for everyone. 3 lives each, 2 minutes to crack it.',
  },
  {
    slug: 'tune-in',
    times: [30, 45, 60],
    defaultTime: 30,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => tuneSong((s as TuneState).songId)?.movie ?? null,
    how: 'Same clip on every phone. Name the movie before the clock runs out.',
  },
  {
    slug: 'music-director',
    times: [15, 20, 30],
    defaultTime: 20,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds, rounds: 1 }),
    answer: (s) => (s as QuizState).answer || null,
    how: 'Same song for everyone. Pick the composer from four.',
  },
  {
    slug: 'name-the-singer',
    times: [15, 20, 30],
    defaultTime: 20,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds, rounds: 1 }),
    answer: (s) => (s as QuizState).answer || null,
    how: 'Same song for everyone. Pick the singer from four.',
  },
  {
    slug: 'poster-puzzle',
    times: [30, 45, 60],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => posterById((s as PosterState).posterId)?.title ?? null,
    how: 'Same scrambled poster for everyone. Guess early for more.',
  },
  {
    slug: 'hot-and-cold',
    times: [20, 30, 45],
    defaultTime: 30,
    defaultRounds: 3,
    roundMs: () => 150_000,
    settings: (turnSeconds) => ({ turnSeconds, rounds: 1 }),
    answer: (s) => (s as HotColdState).secret?.title ?? null,
    how: 'Everyone hunts the same secret movie on their own board. Fewer guesses, bigger pot.',
  },
  {
    slug: 'star-pair',
    times: [30, 45, 60],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => castMovie((s as CastState).movieId)?.title ?? null,
    how: 'Same two stars for everyone. Name their movie.',
  },
  {
    slug: 'directors-cut',
    times: [30, 45, 60],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => castMovie((s as CastState).movieId)?.title ?? null,
    how: 'Same director and star for everyone. Name the movie.',
  },
  {
    slug: 'missing-link',
    times: [30, 45, 60],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => (s as LinkState).puzzle?.person ?? null,
    how: 'Same three movies for everyone. Name the person who links them.',
  },
  {
    slug: 'lost-in-translation',
    times: [15, 20, 30],
    defaultTime: 20,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds, rounds: 1 }),
    answer: (s) => titleById((s as LitState).itemId)?.title ?? null,
    how: 'Same English title for everyone. Type the Telugu original.',
  },
  {
    slug: 'odd-one-out',
    times: [30, 45, 60],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    solved: (s) => ((s as OddState).history.at(-1)?.points ?? 0) > 0,
    answer: (s) => {
      const p = (s as OddState).puzzle;
      return p ? `${personName(p.person)} · odd one: ${oddFilm(p.oddId)?.title ?? ''}` : null;
    },
    how: 'Same four movies for everyone. Tap the odd one out; the link is revealed after.',
  },
  {
    slug: 'the-gist',
    times: [30, 45, 60],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => plotMovie((s as PlotState).movieId)?.title ?? null,
    how: 'Same story for everyone. Name the movie; reading on costs points.',
  },
  {
    slug: 'cast-list',
    times: [30, 45, 60],
    defaultTime: 45,
    defaultRounds: 5,
    roundMs: clocked,
    settings: (turnSeconds) => ({ turnSeconds }),
    answer: (s) => plotMovie((s as PlotState).movieId)?.title ?? null,
    how: 'Same characters for everyone. Name the movie on as few names as you can.',
  },
];

export const partyGame = (slug: string): PartyGame | null => PARTY_GAMES.find((g) => g.slug === slug) ?? null;

/** The game's option defaults, overlaid with any valid picks. */
export function gameOptions(game: PartyGame, picked: Options = {}): Options {
  const out: Options = {};
  for (const o of game.options ?? [])
    out[o.key] = o.choices.some((c) => c.value === picked[o.key]) ? picked[o.key] : o.default;
  return out;
}

/** Did this finished round crack the puzzle (and so race for the speed bonus)? */
export const roundSolved = (game: PartyGame, state: unknown, points: number) =>
  game.solved ? game.solved(state) : points > 0;

/** The actions that set up one round on a phone: a fresh solo game on this round's seed, its clock started. */
export function roundActions(
  game: PartyGame,
  opts: { seed: number; name: string; seconds: number; options?: Options; startAt: number },
): Act[] {
  const settings = game.settings(opts.seconds, gameOptions(game, opts.options));
  return [
    { type: 'NEW_GAME' },
    { type: 'START_GAME', mode: 'solo', names: [opts.name], seed: opts.seed, ...settings },
    { type: 'START_TURN', now: opts.startAt },
  ];
}

/** The round is over on this phone: solved, missed, given up or out of time. */
export const roundOver = (s: PlayState) => s.phase === 'roundOver' || s.phase === 'finished';

/** The solo score. Every round starts from a fresh game, so this is the round's points. */
export const roundScore = (s: PlayState) => s.teams[0]?.score ?? 0;

/** Actions a party phone never sends: the room runs the clock and the rounds. */
export const BLOCKED_IN_PARTY = new Set(['PAUSE', 'RESUME', 'END_GAME', 'NEW_GAME', 'NEXT', 'NEXT_ROUND', 'NEXT_TURN']);
