import { usePreventRemove } from 'expo-router';

import { useConfirm } from '@/components/ui/confirm';
import type { Phase } from '@/lib/game';
import { usePartyPlay } from '@/lib/party-play';

type Guarded = { phase: Phase; clock: { status: string } };
type GuardActions = { type: 'PAUSE'; now: number } | { type: 'RESUME'; now: number } | { type: 'NEW_GAME' };

/**
 * While a game is on (playing or between rounds), leaving the screen by the back button,
 * Android back or a swipe asks first. The clock pauses while the question is up.
 * Resume picks up where it left off; Exit game ends this game (teams and settings are kept
 * for next time) and leaves. In a party round the room asks instead.
 */
export function useExitGuard<A extends { type: string }>(state: Guarded, dispatch: (action: A) => void) {
  const confirm = useConfirm();
  const send = dispatch as unknown as (action: GuardActions) => void;
  const party = usePartyPlay();
  const active = !party && (state.phase === 'playing' || state.phase === 'roundOver');
  const running = state.clock.status === 'running';

  usePreventRemove(active, ({ repeat }) => {
    if (running) send({ type: 'PAUSE', now: Date.now() });
    confirm({
      title: 'Leave the game?',
      message: running ? 'The clock is paused.' : undefined,
      stayLabel: 'Resume',
      leaveLabel: 'Exit game',
    }).then((leave) => {
      if (leave) {
        send({ type: 'NEW_GAME' });
        repeat();
      } else if (running) {
        send({ type: 'RESUME', now: Date.now() });
      }
    });
  });
}
