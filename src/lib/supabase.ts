import 'expo-sqlite/localStorage/install';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * The Supabase client, or null when the keys are missing (see .env.example).
 * Sign-in is optional, so every game works without it; the UI shows sign-in as unavailable instead.
 * Only the publishable key belongs in the app. Never a secret key: it bypasses row level security.
 */
export const supabase: SupabaseClient | null =
  url && publishableKey
    ? createClient(url, publishableKey, {
        auth: {
          storage: localStorage,
          autoRefreshToken: true,
          persistSession: true,
          // Android and iOS have no URL to read a session from.
          detectSessionInUrl: false,
        },
      })
    : null;

// Refresh the session only while the app is in the foreground, as Supabase recommends.
if (supabase) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
