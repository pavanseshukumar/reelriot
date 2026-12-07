import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { saveValue } from '@/lib/persist';
import { cleanName } from '@/lib/profile';

/** Storage name for the player's name (see lib/persist). */
export const NAME_KEY = 'profile-name';

type Profile = {
  /** The player's name, or null until they pick one on the welcome screen. */
  name: string | null;
  setName: (name: string) => void;
};

const ProfileContext = createContext<Profile>({ name: null, setName: () => {} });

export const useProfile = () => useContext(ProfileContext);

/** The player's name. There are no accounts: it lives on this phone and is what others see in party rooms. */
export function ProfileProvider({ initialName, children }: { initialName: string | null; children: ReactNode }) {
  const [name, setLocal] = useState<string | null>(initialName);

  const setName = useCallback((raw: string) => {
    const next = cleanName(raw);
    if (!next) return;
    setLocal(next);
    saveValue(NAME_KEY, next);
  }, []);

  const value = useMemo(() => ({ name, setName }), [name, setName]);
  return <ProfileContext value={value}>{children}</ProfileContext>;
}
