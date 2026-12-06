import { createContext, useContext } from 'react';

/** Whether the first-launch intro has been seen, loaded once at startup by the root layout. */
export type IntroState = { seen: boolean; markSeen: () => void };

export const IntroContext = createContext<IntroState>({ seen: true, markSeen: () => {} });

export const useIntro = () => useContext(IntroContext);

/** Storage name for the flag (see lib/persist loadValue / saveValue). */
export const INTRO_KEY = 'intro-seen';
