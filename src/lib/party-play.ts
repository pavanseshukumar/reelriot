import { createContext, useContext } from 'react';

/**
 * Set while a game screen is playing a party round. The screen's own reducer, header and
 * exit guard read it: the round's state comes from the party instead of storage, the room
 * owns the clock and the rounds, and finishing reports the score to the room.
 */
export type PartyPlay = {
  /** The round's starting state, built with the screen's own reducer. */
  init: <S, A>(reducer: (state: S, action: A) => S, createInitialState: () => S) => S;
  /** Actions the room owns (pause, next round, end game); the screen's buttons for them do nothing. */
  blocked: (action: { type: string }) => boolean;
  /** Every state change; the round's score goes to the room once it's over. */
  onState: (state: unknown) => void;
  over: (state: unknown) => boolean;
  /** Header label, e.g. "Round 2 of 5". */
  kicker: string;
  leave: () => void;
  /** The room is paused: the screen's clock is held and the room draws its pause card on top. */
  paused: boolean;
  /** Pauses the whole room. */
  pause: () => void;
};

export const PartyPlayContext = createContext<PartyPlay | null>(null);

export const usePartyPlay = () => useContext(PartyPlayContext);
