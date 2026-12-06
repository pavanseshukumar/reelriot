export type Team = { id: string; name: string; color: string; score: number };
export type Mode = 'solo' | 'teams';

/** Each starts with a different letter, because avatars show only the first letter. */
export const DEFAULT_TEAM_NAMES = [
  'Biryani Bandits',
  'Mirchi Mavericks',
  'Climax Kings',
  'Tollywood Tigers',
  'Gongura Gang',
  'Interval Bangers',
] as const;

/** Green and red are kept for right / wrong feedback, so teams never use them. */
/** Pastels: dark avatar letters (see inkOn), and no hue shared with the coral accent. */
export const TEAM_COLORS = ['#C9B8FF', '#FFB3D1', '#A8EBC9', '#A9D8FF', '#FFE79A', '#D9C7B0'] as const;

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 6;
export const SOLO_NAME = 'You';

function channel(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** Dark ink above luminance 0.3, otherwise white. */
export function inkOn(hex: string) {
  return luminance(hex) > 0.3 ? '#16120a' : '#ffffff';
}

export function makeTeams(mode: Mode, names: readonly string[]): Team[] {
  if (mode === 'solo') return [{ id: 'solo', name: SOLO_NAME, color: TEAM_COLORS[0], score: 0 }];
  const count = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, names.length));
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i + 1}`,
    name: names[i]?.trim() || DEFAULT_TEAM_NAMES[i],
    color: TEAM_COLORS[i],
    score: 0,
  }));
}

/** Score descending; ties keep the original order. */
export function ranked(teams: readonly Team[]) {
  return teams
    .map((team, index) => ({ team, index }))
    .sort((a, b) => b.team.score - a.team.score || a.index - b.index)
    .map((x) => x.team);
}
