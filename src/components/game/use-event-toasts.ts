import { useEffect, useRef } from 'react';

import { useToast, type ToastKind } from '@/components/ui/toast';
import type { GameEvent } from '@/lib/persist';

type Messages = Record<string, (e: GameEvent) => [string, ToastKind?]>;

/** Common events, shared by most games. Games add or override their own. */
export const COMMON_MESSAGES: Messages = {
  solved: (e) => [`Correct! +${String(e.points)}`, 'right'],
  timeout: () => ["Time's up!", 'wrong'],
  'timeout-steal': (e) => [`Time's up! ${String(e.teamName)} can steal`, 'wrong'],
  'movies-recycled': () => ['All movies played. Reshuffling the list'],
};

/** Turns each new lastEvent into a toast and a haptic. */
export function useEventToasts(lastEvent: GameEvent | null, messages: Messages) {
  const toast = useToast();
  const seen = useRef<number | null>(null);
  const table = useRef(messages);
  useEffect(() => {
    table.current = messages;
  });
  useEffect(() => {
    if (!lastEvent || lastEvent.seq === seen.current) return;
    seen.current = lastEvent.seq;
    const make = table.current[lastEvent.type];
    if (!make) return;
    const [message, kind] = make(lastEvent);
    toast(message, kind ?? 'info');
  }, [lastEvent, toast]);
}
