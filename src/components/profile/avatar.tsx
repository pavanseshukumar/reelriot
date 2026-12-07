import { StyleSheet, View } from 'react-native';

import { T } from '@/components/ui/text';
import { initialOf } from '@/lib/profile';
import { color, font } from '@/theme/tokens';

/** The player's initial in a circle: a coral outline, or filled coral to mark someone (like the host). */
export function Avatar({ name, size = 40, filled = false }: { name: string | null; size?: number; filled?: boolean }) {
  return (
    <View
      style={[
        styles.base,
        { width: size, height: size, borderRadius: size / 2, borderWidth: Math.max(1.5, size / 24) },
        filled ? styles.filled : styles.outline,
      ]}>
      <T
        style={[
          styles.letter,
          {
            fontSize: size * 0.48,
            lineHeight: Math.round(size * 0.62),
            color: filled ? color.accentInk : color.accent,
          },
        ]}>
        {initialOf(name)}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderColor: color.accent },
  filled: { backgroundColor: color.accent },
  outline: { backgroundColor: `${color.accent}1A` },
  letter: { fontFamily: font.display, includeFontPadding: false, textAlign: 'center' },
});
