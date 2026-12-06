import { Pressable, StyleSheet, View } from 'react-native';

import { Sheet } from '@/components/ui/sheet';
import { T } from '@/components/ui/text';
import { CLUE_ROWS, canBuyClue, clueValue, type ClueKey, type ClueSource } from '@/lib/clues';
import { color, radius, space } from '@/theme/tokens';

/** The team picks which clue to buy. Rows are disabled when missing or already shown. */
export function CluePicker({
  open,
  onClose,
  movie,
  shown,
  cost,
  onBuy,
  keys,
}: {
  open: boolean;
  onClose: () => void;
  movie: ClueSource | null;
  shown: ClueKey[];
  cost: number;
  onBuy: (key: ClueKey) => void;
  /** Only these rows (default: all four). */
  keys?: readonly ClueKey[];
}) {
  return (
    <Sheet open={open} onClose={onClose} title={cost > 0 ? `Buy a clue · −${cost}` : "Pick a clue · your turn passes"}>
      <View style={styles.list}>
        {CLUE_ROWS.filter((row) => !keys || keys.includes(row.key)).map((row) => {
          const enabled = canBuyClue(movie, shown, row.key);
          const already = shown.includes(row.key);
          return (
            <Pressable
              key={row.key}
              accessibilityRole="button"
              accessibilityState={{ disabled: !enabled }}
              disabled={!enabled}
              onPress={() => {
                onBuy(row.key);
                onClose();
              }}
              style={({ pressed }) => [styles.row, pressed && styles.pressed, !enabled && styles.disabled]}>
              <View style={styles.flex}>
                <T variant="bodyStrong">{row.label}</T>
                <T variant="caption" tone="muted">
                  {already ? 'Already shown' : clueValue(movie, row.key) == null ? 'Not known for this one' : row.hint}
                </T>
              </View>
              {enabled && cost > 0 && <T variant="number" tone="accent">−{cost}</T>}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

/** Bought clues, shown as chips on the board. */
export function ClueChips({ movie, shown }: { movie: ClueSource | null; shown: ClueKey[] }) {
  if (shown.length === 0) return null;
  return (
    <View style={styles.chips}>
      {shown.map((key) => (
        <View key={key} style={styles.chip}>
          <T variant="label" tone="muted">
            {CLUE_ROWS.find((r) => r.key === key)?.label}
          </T>
          <T variant="bodyStrong">{clueValue(movie, key)}</T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  flex: { flex: 1 },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.45 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.sm,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    gap: 2,
  },
});
