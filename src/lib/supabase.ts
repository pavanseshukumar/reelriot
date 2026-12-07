import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * The Supabase client, used only for online party rooms (Realtime), or null when the keys are
 * missing (see .env.example): party mode then runs as a practice room on this phone.
 * There are no accounts, so no session is kept.
 * Only the publishable key belongs in the app. Never a secret key: it bypasses row level security.
 */
export const supabase: SupabaseClient | null =
  url && publishableKey
    ? createClient(url, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null;
