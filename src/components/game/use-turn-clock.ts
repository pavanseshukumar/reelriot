import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { remainingMs, type Clock } from '@/lib/clock';

type Handlers = { onTimeUp: (now: number) => void; onPause: (now: number) => void };

/**
 * Drives a turn clock from the UI:
 * - re-renders ~10×/s while running (display only; the reducer owns the truth),
 * - fires onTimeUp once when the time runs out,
 * - pauses when the app goes to the background,
 * - keeps the screen awake during a game.
 * Returns the "now" to render with. While the clock isn't running it doesn't matter,
 * because the clock reads its stored remainingMs.
 */
export function useTurnClock(clock: Clock, handlers: Handlers) {
  useKeepAwake();
  const [now, setNow] = useState(() => Date.now());
  const h = useRef(handlers);
  const firedFor = useRef<number | null>(null);

  useEffect(() => {
    h.current = handlers;
  });

  const running = clock.status === 'running';

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!running || clock.endsAt == null || clock.durationMs <= 0) return;
    const t = Date.now();
    if (remainingMs(clock, t) <= 0 && firedFor.current !== clock.endsAt) {
      firedFor.current = clock.endsAt;
      h.current.onTimeUp(t);
    }
  }, [now, running, clock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') h.current.onPause(Date.now());
    });
    return () => sub.remove();
  }, []);

  return now;
}
