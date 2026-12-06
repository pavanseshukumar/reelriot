/**
 * Night Show: the ReelRiot hub look.
 * A dark cinema hall with a curtain-coral accent and pastel team colours. Team colours and feedback colours
 * (right / wrong / steal) are kept apart from the accent so they always read.
 */

export const color = {
  bg: '#0E0B14',
  surface: '#18131F',
  surfaceRaised: '#1C1526',
  line: '#2A2433',
  lineStrong: '#3A2F48',
  scrim: 'rgba(8, 6, 12, 0.82)',

  text: '#F3EEE6',
  textDim: '#CFC7BB',
  textMuted: '#A79FB3',

  accent: '#FF6F59',
  accentInk: '#1F0A06',

  right: '#15803D',
  wrong: '#DC2626',
  steal: '#FACC15',
} as const;

/** Font family names as registered by @expo-google-fonts. Set the family, never fontWeight. */
export const font = {
  display: 'Anton_400Regular',
  body: 'Manrope_400Regular',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_800ExtraBold',
} as const;

export const radius = { sm: 10, md: 16, lg: 20, xl: 24, pill: 999 } as const;

/** 4-pt spacing scale. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

/** Pass-the-phone sizing: big targets that work at arm's length. */
export const touch = { min: 48, game: 56, hero: 64 } as const;
