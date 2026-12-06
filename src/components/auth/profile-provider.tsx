import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { saveValue } from '@/lib/persist';
import { cleanName } from '@/lib/profile';

import { useAuth } from './auth-provider';

/** Storage name for the player's name (see lib/persist). */
export const NAME_KEY = 'profile-name';

type Profile = {
  /** The player's name, or null until they pick one on the welcome screen. */
  name: string | null;
  setName: (name: string) => void;
};

const ProfileContext = createContext<Profile>({ name: null, setName: () => {} });

export const useProfile = () => useContext(ProfileContext);

const accountName = (username: string | null | undefined) => (username ? cleanName(username) || null : null);

/**
 * The player's name lives on the phone, so guests have one too. When signed in it is also kept on the
 * account: an account's saved name wins, so signing in on a new phone brings it back,
 * and a guest's name is copied up the first time they sign in.
 */
export function ProfileProvider({ initialName, children }: { initialName: string | null; children: ReactNode }) {
  const { user, saveUsername } = useAuth();
  const [name, setLocal] = useState<string | null>(initialName);

  const store = useCallback((next: string) => {
    setLocal(next);
    saveValue(NAME_KEY, next);
  }, []);

  const userId = user?.id;
  const saved = accountName(user?.username);

  // When someone signs in, an account's saved name replaces the local one (adjusted during render,
  // as React recommends for state that follows a changed value).
  const [seenUser, setSeenUser] = useState<string | undefined>(undefined);
  if (userId !== seenUser) {
    setSeenUser(userId);
    if (userId && saved && saved !== name) setLocal(saved);
  }

  // ...then remember it on the phone, or copy a guest's name up to an account that has none.
  useEffect(() => {
    if (!userId) return;
    if (saved) saveValue(NAME_KEY, saved);
    else if (name) saveUsername(name);
    // Only when the signed-in user changes, not on every rename (setName handles those).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const setName = useCallback(
    (raw: string) => {
      const next = cleanName(raw);
      if (!next) return;
      store(next);
      if (userId) saveUsername(next);
    },
    [store, userId, saveUsername],
  );

  const value = useMemo(() => ({ name, setName }), [name, setName]);
  return <ProfileContext value={value}>{children}</ProfileContext>;
}
