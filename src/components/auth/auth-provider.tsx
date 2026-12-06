import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { authErrorMessage, DEMO_CODE, demoUser, type AccountUser } from '@/lib/auth';
import { loadValue, saveValue } from '@/lib/persist';
import { supabase } from '@/lib/supabase';

/** Without Supabase keys, development builds sign in against a pretend backend so the flow can be tried. */
const DEMO = !supabase && __DEV__;
const DEMO_KEY = 'demo-user';

type Result = { error: string | null };

type AuthState = {
  /** False when sign-in can't be offered (no Supabase keys in a release build). */
  available: boolean;
  /** True when sign-in is pretend: no email is sent and the code is always DEMO_CODE. */
  demo: boolean;
  /** True until the saved session has been read at launch. */
  loading: boolean;
  user: AccountUser | null;
  email: string | null;
  sendCode: (email: string) => Promise<Result>;
  verifyCode: (email: string, code: string) => Promise<Result>;
  /** Saves the player's name on the account. */
  saveUsername: (name: string) => void;
  signOut: () => Promise<void>;
};

const none = async (): Promise<Result> => ({ error: 'Sign-in isn’t set up in this build.' });

const AuthContext = createContext<AuthState>({
  available: false,
  demo: false,
  loading: false,
  user: null,
  email: null,
  sendCode: none,
  verifyCode: none,
  saveUsername: () => {},
  signOut: async () => {},
});

export const useAuth = () => useContext(AuthContext);

function fromSession(session: Session | null): AccountUser | null {
  if (!session) return null;
  const { id, email, created_at, user_metadata } = session.user;
  const username = typeof user_metadata?.username === 'string' ? user_metadata.username : null;
  return { id, email: email ?? '', createdAt: created_at ?? null, username };
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Keeps the signed-in account in context. Signing in is optional: every game works without it. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(!!supabase || DEMO);

  useEffect(() => {
    let live = true;
    if (supabase) {
      supabase.auth
        .getSession()
        .then(({ data }) => live && setUser(fromSession(data.session)))
        .finally(() => live && setLoading(false));
      const { data } = supabase.auth.onAuthStateChange((_event, next) => setUser(fromSession(next)));
      return () => {
        live = false;
        data.subscription.unsubscribe();
      };
    }
    if (DEMO) {
      loadValue<AccountUser | null>(DEMO_KEY, null)
        .then((saved) => live && setUser(saved))
        .finally(() => live && setLoading(false));
    }
    return () => {
      live = false;
    };
  }, []);

  const storeDemo = useCallback((next: AccountUser | null) => {
    setUser(next);
    saveValue(DEMO_KEY, next);
  }, []);

  const sendCode = useCallback(async (email: string): Promise<Result> => {
    if (supabase) {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      return { error: error ? authErrorMessage(error, 'send') : null };
    }
    if (DEMO) {
      await pause(600);
      return { error: null };
    }
    return none();
  }, []);

  const verifyCode = useCallback(
    async (email: string, code: string): Promise<Result> => {
      if (supabase) {
        const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
        return { error: error ? authErrorMessage(error, 'verify') : null };
      }
      if (DEMO) {
        await pause(600);
        if (code !== DEMO_CODE) return { error: `That code didn’t match. In demo mode it’s ${DEMO_CODE}.` };
        storeDemo(demoUser(email, new Date()));
        return { error: null };
      }
      return none();
    },
    [storeDemo],
  );

  const saveUsername = useCallback(
    (name: string) => {
      if (supabase) supabase.auth.updateUser({ data: { username: name } }).catch(() => {});
      else if (DEMO && user) storeDemo({ ...user, username: name });
    },
    [user, storeDemo],
  );

  const signOut = useCallback(async () => {
    // Local scope signs this phone out even when offline.
    if (supabase) await supabase.auth.signOut({ scope: 'local' });
    else if (DEMO) storeDemo(null);
  }, [storeDemo]);

  const value = useMemo<AuthState>(
    () => ({
      available: !!supabase || DEMO,
      demo: DEMO,
      loading,
      user,
      email: user?.email ?? null,
      sendCode,
      verifyCode,
      saveUsername,
      signOut,
    }),
    [loading, user, sendCode, verifyCode, saveUsername, signOut],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
