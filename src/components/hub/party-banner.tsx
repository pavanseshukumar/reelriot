import { router, type Href } from 'expo-router';
import { ChevronRight, PartyPopper } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/ui/text';
import { color, radius, space } from '@/theme/tokens';

/** The way into Party mode from home: friends play together, each on their own phone. */
export function PartyBanner() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Party mode. Play together from anywhere, solo or in teams."
      onPress={() => router.push('/party' as Href)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.icon}>
        <PartyPopper size={24} color={color.accentInk} strokeWidth={2} />
      </View>
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <T variant="title">Party mode</T>
          <View style={styles.new}>
            <T variant="label" style={styles.newText}>
              New
            </T>
          </View>
        </View>
        <T variant="caption" tone="dim">
          Friends far away? Everyone plays on their own phone. Solo or teams.
        </T>
      </View>
      <ChevronRight size={20} color={color.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: `${color.accent}14`,
    borderWidth: 1,
    borderColor: `${color.accent}55`,
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.accent,
    transform: [{ rotate: '-6deg' }],
  },
  text: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  new: { paddingHorizontal: 6, height: 18, borderRadius: 6, justifyContent: 'center', backgroundColor: color.accent },
  newText: { fontSize: 10, lineHeight: 14, color: color.accentInk },
});
