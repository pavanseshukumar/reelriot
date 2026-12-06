export type ClueKey = 'year' | 'lead' | 'director' | 'music';

export type ClueSource = { year?: number; lead?: string; director?: string; music?: string };

export const CLUE_ROWS: readonly { key: ClueKey; label: string; hint: string }[] = [
  { key: 'year', label: 'Year', hint: 'When it came out' },
  { key: 'lead', label: 'Starring', hint: "Who's in it" },
  { key: 'director', label: 'Director', hint: 'Who directed it' },
  { key: 'music', label: 'Music', hint: 'Who scored it' },
];

export function clueValue(movie: ClueSource | null | undefined, key: ClueKey): string | null {
  const v = movie?.[key];
  if (v == null || v === '') return null;
  return String(v);
}

export function canBuyClue(movie: ClueSource | null | undefined, shown: readonly ClueKey[], key: ClueKey) {
  return !shown.includes(key) && clueValue(movie, key) != null;
}
