/**
 * How long a game runs: a number of rounds, or endless (play until someone ends it).
 * Stored as a plain number so saves stay JSON: 0 means endless.
 * Older saves have no rounds at all; they read as endless, which is how those games used to play.
 */

export const ENDLESS = 0;
export const MIN_CUSTOM_ROUNDS = 1;
export const MAX_CUSTOM_ROUNDS = 99;
/** The standard choices on a setup screen, next to ∞ and Custom. */
export const ROUND_PRESETS = [3, 5, 10] as const;

/** A whole number from 1 to 99, or 0 for endless. Anything else falls back. */
export function cleanRounds(value: unknown, fallback: number = ENDLESS): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const r = Math.round(n);
  if (r === ENDLESS) return ENDLESS;
  return Math.min(MAX_CUSTOM_ROUNDS, Math.max(MIN_CUSTOM_ROUNDS, r));
}

export const isEndless = (rounds: number | undefined) => !rounds;

/** True once `played` rounds have used up the limit (never for endless). */
export const roundsDone = (rounds: number | undefined, played: number) => !!rounds && played >= rounds;

/** "Round 3 of 5", or "Round 3" when endless. `word` swaps "Round" for e.g. "Secret". */
export const roundTitle = (round: number, rounds: number | undefined, word = 'Round') =>
  rounds ? `${word} ${round} of ${rounds}` : `${word} ${round}`;

/** For a summary line: "5 rounds", "1 round", "Endless". */
export const roundsText = (rounds: number | undefined, unit = 'round') =>
  rounds ? `${rounds} ${rounds === 1 ? unit : `${unit}s`}` : 'Endless';
