import { router } from 'expo-router';
import { ChevronLeft, LogOut } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { usePartyPlay } from '@/lib/party-play';
import { color, space } from '@/theme/tokens';

import { IconButton } from './button';
import { T } from './text';

type Props = {
  children: ReactNode;
  title?: string;
  /** Small label above the title, in the game's accent. */
  kicker?: string;
  accent?: string;
  right?: ReactNode;
  back?: boolean;
  scroll?: boolean;
  /** Pinned under the content (e.g. the guess bar). */
  footer?: ReactNode;
};

export function Screen({ children, title, kicker, accent = color.accent, right, back, scroll = true, footer }: Props) {
  // In a party round the room owns the header: its round label, and leaving the room instead of back or pause.
  const party = usePartyPlay();
  if (party) {
    back = false;
    kicker = party.kicker;
    right = (
      <IconButton label="Leave the room" onPress={party.leave}>
        <LogOut size={20} color={color.textDim} />
      </IconButton>
    );
  }
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.flex]}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right', 'bottom']}>
      {(title || back || right) && (
        <View style={styles.header}>
          {back && (
            <IconButton label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
              <ChevronLeft size={22} color={color.text} />
            </IconButton>
          )}
          <View style={styles.flex}>
            {kicker && (
              <T variant="label" style={{ color: accent }}>
                {kicker}
              </T>
            )}
            {title && (
              <T variant="display" numberOfLines={1}>
                {title}
              </T>
            )}
          </View>
          {right}
        </View>
      )}
      {body}
      {footer}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.lg },
  flex: { flex: 1 },
});
