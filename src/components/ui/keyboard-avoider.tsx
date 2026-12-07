import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, LayoutAnimation, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = { children: ReactNode; style?: StyleProp<ViewStyle> };

/**
 * Keeps a screen's content and pinned footer above the on-screen keyboard. Wrap a `Screen` in it.
 *
 * `Screen` already pads its bottom by the safe-area inset. On Android (edge-to-edge) that inset
 * grows to include the keyboard, so nothing more is needed there; padding again would squeeze the
 * page to nothing (which is what React Native's KeyboardAvoidingView did). On iOS the inset stays at
 * the home indicator, so this adds the rest of the keyboard's height.
 */
export function KeyboardAvoider({ children, style }: Props) {
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(0);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const animate = () => {
      if (ios) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    };
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      animate();
      setKeyboard(e.endCoordinates.height);
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      animate();
      setKeyboard(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // whatever part of the keyboard the bottom inset doesn't already cover
  const pad = Math.max(0, Math.round(keyboard - insets.bottom));
  return <View style={[style, { paddingBottom: pad }]}>{children}</View>;
}
