/** Pieces every game engine shares. */
import type { GameEvent } from './persist';
import type { Team } from './teams';

export type Phase = 'setup' | 'playing' | 'roundOver' | 'finished';
export type Outcome = 'solved' | 'unsolved' | 'revealed';

export type RoundRecord = {
  round: number;
  itemId: string;
  label: string;
  outcome: Outcome;
  teamId: string | null;
  points: number;
  steal: boolean;
};

type WithEvents = { seq: number; lastEvent: GameEvent | null };

/** Attach a new event for the UI (toast, haptic). */
export function emit<S extends WithEvents>(state: S, type: string, extra: Record<string, unknown> = {}): S {
  const seq = state.seq + 1;
  return { ...state, seq, lastEvent: { seq, type, ...extra } };
}

export function award(teams: Team[], teamId: string | null | undefined, points: number): Team[] {
  if (!teamId || points === 0) return teams;
  return teams.map((t) => (t.id === teamId ? { ...t, score: t.score + points } : t));
}

export const nextIndex = (i: number, n: number) => (n > 0 ? (i + 1) % n : 0);

/** A steal gets half the time, rounded up. */
export const stealSeconds = (turnSeconds: number) => Math.ceil(turnSeconds / 2);

export const PHASES: readonly Phase[] = ['setup', 'playing', 'roundOver', 'finished'];
