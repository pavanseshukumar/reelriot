import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { usePartyPlay } from './party-play';

/** Every game state carries a version and a lastEvent (which is never saved). */
export type GameEvent = { seq: number; type: string; [key: string]: unknown };
export type Persistable = { version: number; lastEvent: GameEvent | null };

type Options<S> = {
  version: number;
  /** Upgrade an older-shaped save; return null to drop it. */
  migrate?: (raw: unknown) => unknown;
  validate: (value: unknown) => value is S;
  /** Fix up a restored state, e.g. pause a running clock. */
  restore?: (state: S, now: number) => S;
};

const HYDRATE = '@@persist/HYDRATE';
type Hydrate<S> = { type: typeof HYDRATE; state: S };

export function storageKey(name: string) {
  return `reelriot:${name}`;
}

/**
 * A pure reducer whose state is saved on every change and restored on launch.
 * Saves with the wrong version, or that fail validation, fall back to a fresh state.
 * In a party round nothing is saved: the party hands over the round's state and takes the score.
 */
export function usePersistentReducer<S extends Persistable, A extends { type: string }>(
  name: string,
  reducer: (state: S, action: A) => S,
  createInitialState: () => S,
  options: Options<S>,
) {
  const key = storageKey(name);
  const opts = useRef(options);
  const party = usePartyPlay();
  const [hydrated, setHydrated] = useState(party != null);

  const wrapped = useCallback(
    (state: S, action: A | Hydrate<S>) =>
      action.type === HYDRATE ? (action as Hydrate<S>).state : reducer(state, action as A),
    [reducer],
  );
  const [state, rawDispatch] = useReducer(wrapped, undefined, () =>
    party ? party.init(reducer, createInitialState) : createInitialState(),
  );
  const dispatch = useCallback(
    (action: A) => {
      if (party?.blocked(action)) return;
      rawDispatch(action);
    },
    [party],
  );

  useEffect(() => {
    if (party) return;
    let cancelled = false;
    (async () => {
      try {
        const text = await AsyncStorage.getItem(key);
        if (!text || cancelled) return;
        let raw: unknown = JSON.parse(text);
        const { version, migrate, validate, restore } = opts.current;
        if (migrate) raw = migrate(raw);
        if (!raw || (raw as Persistable).version !== version) return;
        const candidate = { ...(raw as object), lastEvent: null };
        if (!validate(candidate)) return;
        const restored = restore ? restore(candidate, Date.now()) : candidate;
        rawDispatch({ type: HYDRATE, state: restored });
      } catch {
        // Corrupt save: start fresh.
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a screen is either in a party or not for its whole life
  }, [key]);

  // The room's pause holds this round's clock too (the screen's own pause buttons are blocked).
  const roomPaused = party?.paused ?? false;
  const wasPaused = useRef(false);
  useEffect(() => {
    if (!party || roomPaused === wasPaused.current) return;
    wasPaused.current = roomPaused;
    rawDispatch({ type: roomPaused ? 'PAUSE' : 'RESUME', now: Date.now() } as unknown as A);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a pause change
  }, [roomPaused]);

  useEffect(() => {
    if (party) {
      party.onState(state);
      return;
    }
    if (!hydrated) return;
    const { lastEvent: _omit, ...rest } = state;
    AsyncStorage.setItem(key, JSON.stringify(rest)).catch(() => {});
  }, [key, state, hydrated, party]);

  // A finished party round shows nothing while the room takes over.
  return [state, dispatch, party ? !party.over(state) : hydrated] as const;
}

/** Plain JSON values shared across games, e.g. used item ids. */
export async function loadValue<T>(name: string, fallback: T): Promise<T> {
  try {
    const text = await AsyncStorage.getItem(storageKey(name));
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Save a plain JSON value under the same prefix as loadValue. Failures are ignored. */
export async function saveValue<T>(name: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(storageKey(name), JSON.stringify(value));
  } catch {
    // storage full or unavailable: the app still works, it just forgets
  }
}
