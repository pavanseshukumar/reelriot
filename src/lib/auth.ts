/** Pure helpers for email-code sign-in, kept apart from the UI so they can be tested. */

/** Supabase sends a 6-digit code by default; projects can set up to 10. */
export const CODE_MIN = 6;
export const CODE_MAX = 10;
/** Boxes shown for the code, and the length that signs in as soon as it's typed: Supabase's default. */
export const CODE_LENGTH = 6;

/** Supabase lets one address request a new code about once a minute. */
export const RESEND_SECONDS = 60;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** A light check: something@something.tld. The server does the real validation. */
export function isEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(raw));
}

/** Keeps digits only, so pasted codes like "123 456" or "123-456" still work. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, CODE_MAX);
}

export const isCode = (code: string) => code.length >= CODE_MIN && code.length <= CODE_MAX;

/** "player@example.com" → "pl•••@example.com", so the address is recognisable but not fully on show. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(3, name.length - 2)))}@${domain}`;
}

/** The signed-in account, whichever backend it came from. */
export type AccountUser = {
  id: string;
  email: string;
  /** ISO time the account was made, when known. */
  createdAt: string | null;
  /** The player's name saved on the account. */
  username: string | null;
};

/** Demo sign-in (development builds without Supabase keys) accepts this code and nothing else. */
export const DEMO_CODE = '123456';

/** A pretend account for demo sign-in: the same email always gets the same id. */
export function demoUser(email: string, now: Date): AccountUser {
  return {
    id: `demo:${normalizeEmail(email)}`,
    email: normalizeEmail(email),
    createdAt: now.toISOString(),
    username: null,
  };
}

type ErrorLike = { message?: string; status?: number; code?: string; name?: string } | null | undefined;

/** Turns a Supabase auth error into a short message for the player. */
export function authErrorMessage(error: ErrorLike, step: 'send' | 'verify'): string {
  const text = `${error?.code ?? ''} ${error?.message ?? ''}`.toLowerCase();
  if (error?.status === 429 || text.includes('rate limit') || text.includes('over_email_send_rate_limit')) {
    return 'Too many codes asked for. Wait a minute, then try again.';
  }
  if (text.includes('expired') || text.includes('otp_expired')) {
    return 'That code has expired. Send a new one.';
  }
  if (step === 'verify' && (text.includes('invalid') || text.includes('token'))) {
    return "That code didn't work. Check it, or send a new one.";
  }
  if (text.includes('signups not allowed') || text.includes('signup_disabled')) {
    return "New accounts aren't open right now.";
  }
  if (text.includes('network') || text.includes('fetch') || error?.name === 'AuthRetryableFetchError') {
    return 'No connection. Check your internet and try again.';
  }
  return step === 'send' ? "Couldn't send the code. Try again." : "Couldn't sign you in. Try again.";
}
