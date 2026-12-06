import { Pressable, StyleSheet, View } from 'react-native';

import { color, font, radius } from '@/theme/tokens';

import { T } from './text';

type Option<V> = { value: V; label: string };

/** A row of pill options; the chosen one fills with the accent. */
export function Segmented<V extends string | number>({
  options,
  value,
  onChange,
  accent = color.accent,
  label,
}: {
  options: readonly Option<V>[];
  value: V;
  onChange: (v: V) => void;
  accent?: string;
  label: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.row}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.pill, selected ? { backgroundColor: accent, borderColor: accent } : null]}>
            <T style={[styles.text, { color: selected ? color.accentInk : color.textDim }]}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { fontFamily: font.bold, fontSize: 14 },
});
