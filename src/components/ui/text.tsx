import { StyleSheet, Text, type TextProps } from 'react-native';

import { color, font } from '@/theme/tokens';

export type TextVariant = 'hero' | 'display' | 'title' | 'body' | 'bodyStrong' | 'label' | 'caption' | 'number';

export type TProps = TextProps & { variant?: TextVariant; tone?: 'default' | 'dim' | 'muted' | 'accent' | 'ink' };

const tones = {
  default: color.text,
  dim: color.textDim,
  muted: color.textMuted,
  accent: color.accent,
  ink: color.accentInk,
} as const;

export function T({ variant = 'body', tone = 'default', style, ...rest }: TProps) {
  return <Text {...rest} style={[styles[variant], { color: tones[tone] }, style]} />;
}

const styles = StyleSheet.create({
  /** Anton is used in caps, like a poster title. */
  hero: { fontFamily: font.display, fontSize: 44, lineHeight: 48, textTransform: 'uppercase', letterSpacing: 0.4 },
  display: { fontFamily: font.display, fontSize: 32, lineHeight: 36, textTransform: 'uppercase', letterSpacing: 0.3 },
  title: { fontFamily: font.display, fontSize: 20, lineHeight: 24, textTransform: 'uppercase', letterSpacing: 0.3 },
  body: { fontFamily: font.body, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: font.semibold, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: font.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1.6, textTransform: 'uppercase' },
  caption: { fontFamily: font.body, fontSize: 12, lineHeight: 16 },
  /** Tabular figures, so scores and timers don't jump as they change. */
  number: { fontFamily: font.bold, fontSize: 18, lineHeight: 22, fontVariant: ['tabular-nums'] },
});
