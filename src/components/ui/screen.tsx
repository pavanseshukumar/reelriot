import { router } from 'expo-router';
import { ChevronLeft, LogOut, Pause } from 'lucide-react-native';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { StyleSheet, View, type ScrollView as RNScrollView } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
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
  /** Turn off to stop the page scrolling (e.g. while a row is being dragged). */
  scrollEnabled?: boolean;
  /** The page's scroll view, for screens that scroll something into view themselves. */
  scrollRef?: Ref<ComponentRef<typeof RNScrollView>>;
  /** Pinned under the content (e.g. the guess bar). */
  footer?: ReactNode;
  /** Pinned under the header, above the scrolling content (e.g. a timer that must stay in view). */
  pinned?: ReactNode;
};

export function Screen({
  children,
  title,
  kicker,
  accent = color.accent,
  right,
  back,
  scroll = true,
  scrollEnabled = true,
  scrollRef,
  footer,
  pinned,
}: Props) {
  // In a party round the room owns the header: its round label, and leaving the room instead of back or pause.
  const party = usePartyPlay();
  if (party) {
    back = false;
    kicker = party.kicker;
    right = (
      <View style={styles.actions}>
        <IconButton label="Pause the game for everyone" onPress={party.pause} disabled={party.paused}>
          <Pause size={20} color={color.text} />
        </IconButton>
        <IconButton label="Leave the room" onPress={party.leave}>
          <LogOut size={20} color={color.textDim} />
        </IconButton>
      </View>
    );
  }
  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.content}
      scrollEnabled={scrollEnabled}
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
      {pinned && <View style={styles.pinned}>{pinned}</View>}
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
  pinned: { paddingHorizontal: space.xl, paddingBottom: space.md },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.lg },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: space.xs },
});
