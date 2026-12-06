import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { color, radius, space } from '@/theme/tokens';

import { Button } from './button';
import { T } from './text';

export type ConfirmOptions = {
  title: string;
  message?: string;
  /** The safe choice, shown first and highlighted. */
  stayLabel: string;
  /** The choice that resolves the promise with true. */
  leaveLabel: string;
};

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>(() => Promise.resolve(false));

/** Centred dialog over a scrim. Android back or a tap on the stay button resolves false. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((leave: boolean) => void) | null>(null);

  const confirm = useCallback<Confirm>(
    (next) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setOptions(next);
      }),
    [],
  );

  const close = (leave: boolean) => {
    resolver.current?.(leave);
    resolver.current = null;
    setOptions(null);
  };

  return (
    <ConfirmContext value={confirm}>
      {children}
      <Modal visible={options != null} transparent animationType="fade" onRequestClose={() => close(false)} statusBarTranslucent>
        <View style={styles.scrim}>
          {options && (
            <Animated.View entering={ZoomIn.duration(180)} style={styles.card} accessibilityViewIsModal>
              <T variant="title">{options.title}</T>
              {!!options.message && (
                <T variant="body" tone="dim">
                  {options.message}
                </T>
              )}
              <View style={styles.buttons}>
                <Button size="lg" fill label={options.stayLabel} onPress={() => close(false)} />
                <Button size="lg" fill variant="secondary" label={options.leaveLabel} onPress={() => close(true)} />
              </View>
            </Animated.View>
          )}
        </View>
      </Modal>
    </ConfirmContext>
  );
}

export const useConfirm = () => useContext(ConfirmContext);

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: color.scrim, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: {
    alignSelf: 'stretch',
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.surfaceRaised,
  },
  buttons: { gap: space.sm, marginTop: space.sm },
});
