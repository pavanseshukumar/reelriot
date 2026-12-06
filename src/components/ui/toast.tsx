import * as Haptics from 'expo-haptics';
import { Check, Info, X } from 'lucide-react-native';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, radius, space } from '@/theme/tokens';

import { T } from './text';

export type ToastKind = 'info' | 'right' | 'wrong';
type ToastItem = { id: number; message: string; kind: ToastKind };

const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(() => {});

/** Haptics go with every cue, so colour is never the only signal. */
export function feedback(kind: ToastKind) {
  if (Platform.OS === 'web') return;
  const type =
    kind === 'right'
      ? Haptics.NotificationFeedbackType.Success
      : kind === 'wrong'
        ? Haptics.NotificationFeedbackType.Error
        : Haptics.NotificationFeedbackType.Warning;
  Haptics.notificationAsync(type).catch(() => {});
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();

  const show = useCallback((message: string, kind: ToastKind = 'info') => {
    if (timer.current) clearTimeout(timer.current);
    setItem({ id: Date.now(), message, kind });
    feedback(kind);
    timer.current = setTimeout(() => setItem(null), 2200);
  }, []);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const Icon = item?.kind === 'right' ? Check : item?.kind === 'wrong' ? X : Info;
  const tint = item?.kind === 'right' ? color.right : item?.kind === 'wrong' ? color.wrong : color.accent;

  return (
    <ToastContext.Provider value={show}>
      {children}
      {item && (
        <View pointerEvents="none" style={[styles.wrap, { top: insets.top + space.sm }]}>
          <Animated.View
            key={item.id}
            entering={FadeInUp.duration(180)}
            exiting={FadeOutUp.duration(160)}
            accessibilityLiveRegion="polite"
            style={styles.toast}>
            <View style={[styles.badge, { backgroundColor: tint }]}>
              <Icon size={16} color={item.kind === 'info' ? color.accentInk : '#fff'} strokeWidth={3} />
            </View>
            <T variant="bodyStrong" style={styles.text}>
              {item.message}
            </T>
          </Animated.View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    maxWidth: 480,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  badge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  text: { flexShrink: 1 },
});
