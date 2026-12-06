import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { color, font, radius, touch } from '@/theme/tokens';

import { T } from './text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'md' | 'lg' | 'hero';

export type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  fill?: boolean;
};

const heights: Record<Size, number> = { md: touch.min, lg: touch.game, hero: touch.hero };
const fontSizes: Record<Size, number> = { md: 15, lg: 17, hero: 20 };

export function Button({ label, variant = 'primary', size = 'md', icon, style, fill, disabled, ...rest }: ButtonProps) {
  const v = variants[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      {...rest}
      style={({ pressed }) => [
        styles.base,
        { height: heights[size], backgroundColor: v.bg, borderColor: v.border },
        fill && styles.fill,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}>
      <View style={styles.row}>
        {icon}
        <T style={{ color: v.fg, fontFamily: font.bold, fontSize: fontSizes[size] }}>{label}</T>
      </View>
    </Pressable>
  );
}

const variants: Record<Variant, { bg: string; fg: string; border: string }> = {
  primary: { bg: color.accent, fg: color.accentInk, border: color.accent },
  secondary: { bg: 'transparent', fg: color.text, border: color.lineStrong },
  ghost: { bg: 'transparent', fg: color.textDim, border: 'transparent' },
  danger: { bg: 'transparent', fg: '#FCA5A5', border: '#7F1D1D' },
};

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fill: { alignSelf: 'stretch' },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.9 },
  disabled: { opacity: 0.4 },
});

/** Round icon-only button; always pass an accessibility label. */
export function IconButton({
  label,
  children,
  onPress,
  disabled,
}: {
  label: string;
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [iconStyles.base, pressed && styles.pressed, disabled && styles.disabled]}>
      {children}
    </Pressable>
  );
}

const iconStyles = StyleSheet.create({
  base: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
