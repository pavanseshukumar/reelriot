/** Player name helpers, kept apart from the UI so they can be tested. */

export const NAME_MAX = 20;

/** Trims and collapses inner spaces, and caps the length. */
export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

export const isName = (raw: string) => cleanName(raw).length > 0;

/** The letter shown in the avatar: the first letter or digit of the name, upper-cased. */
export function initialOf(name: string | null | undefined): string {
  const match = (name ?? '').match(/[\p{L}\p{N}]/u);
  return match ? match[0].toLocaleUpperCase() : '?';
}
