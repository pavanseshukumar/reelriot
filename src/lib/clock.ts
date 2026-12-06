/**
 * Turn clock: ready → running ⇄ paused.
 * Stores an absolute `endsAt` while running and `remainingMs` while paused;
 * never counts down with a ticking counter. `now` always comes from the action.
 */

export type ClockStatus = 'ready' | 'running' | 'paused';
export type Clock = { status: ClockStatus; durationMs: number; endsAt: number | null; remainingMs: number };

/** A guess at 0.1 s left must not lose to a slightly late timer. */
export const GRACE_MS = 300;

export function readyClock(durationMs: number): Clock {
  return { status: 'ready', durationMs, endsAt: null, remainingMs: durationMs };
}

export function startClock(clock: Clock, now: number): Clock {
  if (clock.status === 'running') return clock;
  return { ...clock, status: 'running', endsAt: now + clock.remainingMs };
}

export function pauseClock(clock: Clock, now: number): Clock {
  if (clock.status !== 'running' || clock.endsAt == null) return clock;
  return { ...clock, status: 'paused', endsAt: null, remainingMs: Math.max(0, clock.endsAt - now) };
}

export const resumeClock = (clock: Clock, now: number) => (clock.status === 'paused' ? startClock(clock, now) : clock);

export function remainingMs(clock: Clock, now: number) {
  if (clock.status === 'running' && clock.endsAt != null) {
    // Clamp, so a stale render-time "now" can never show more than the full turn.
    return Math.min(clock.durationMs, Math.max(0, clock.endsAt - now));
  }
  return clock.remainingMs;
}

export function elapsedFraction(clock: Clock, now: number) {
  if (clock.durationMs <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - remainingMs(clock, now) / clock.durationMs));
}

/** A durationMs of 0 means an untimed turn: it never runs out. */
export const isUntimed = (clock: Clock) => clock.durationMs <= 0;

/** Accepts actions up to GRACE_MS after the deadline. */
export function isWithinTime(clock: Clock, now: number) {
  if (clock.status === 'running' && isUntimed(clock)) return true;
  return clock.status === 'running' && clock.endsAt != null && now <= clock.endsAt + GRACE_MS;
}

/** A TIME_UP that fires more than GRACE_MS early is ignored. Untimed turns never time out. */
export function isTimeUp(clock: Clock, now: number) {
  if (isUntimed(clock)) return false;
  return clock.status === 'running' && clock.endsAt != null && now >= clock.endsAt - GRACE_MS;
}

/** A game restored from storage while its timer was running comes back paused. */
export function restoreClock(clock: Clock, now: number): Clock {
  return pauseClock(clock, now);
}
