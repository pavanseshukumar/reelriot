import { useEffect, useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { T } from '@/components/ui/text';
import { CODE_LENGTH, CODE_MAX, cleanCode } from '@/lib/auth';
import { color, font, radius } from '@/theme/tokens';

type Props = {
  value: string;
  onChange: (code: string) => void;
  /** Called once the code reaches CODE_LENGTH digits, or on the keyboard's done key. */
  onFilled: (code: string) => void;
  error?: boolean;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  /** Defaults are for the emailed sign-in code; a party room code passes its own. */
  length?: number;
  maxLength?: number;
  clean?: (raw: string) => string;
  /** 'code' is letters and digits, upper-cased (room codes). */
  kind?: 'digits' | 'code';
  label?: string;
  autoFocus?: boolean;
};

/** A blinking bar in the box the next digit goes into. */
function Caret() {
  const on = useSharedValue(1);
  useEffect(() => {
    on.set(withRepeat(withSequence(withTiming(0, { duration: 450 }), withTiming(1, { duration: 450 })), -1));
  }, [on]);
  const style = useAnimatedStyle(() => ({ opacity: on.get() }));
  return <Animated.View style={[styles.caret, style]} />;
}

/**
 * One box per digit. A single invisible input sits on top and takes the typing, so paste and the
 * keyboard's one-time-code suggestion still fill every box at once. Longer codes (projects can use
 * up to 10 digits) add boxes as they're typed.
 */
export function CodeInput({
  value,
  onChange,
  onFilled,
  error,
  inputRef,
  length = CODE_LENGTH,
  maxLength = CODE_MAX,
  clean = cleanCode,
  kind = 'digits',
  label = `One-time code, ${CODE_LENGTH} digits`,
  autoFocus,
}: Props) {
  const [focused, setFocused] = useState(false);
  const shown = Math.min(maxLength, Math.max(length, value.length));
  const digits = kind === 'digits';

  return (
    <View style={styles.row}>
      {Array.from({ length: shown }, (_, i) => {
        const digit = value[i];
        const active = focused && i === value.length;
        return (
          <View
            key={i}
            style={[styles.box, digit != null && styles.filled, active && styles.active, error && styles.error]}>
            {digit != null ? <T style={styles.digit}>{digit}</T> : active ? <Caret /> : null}
          </View>
        );
      })}
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(raw) => {
          const next = clean(raw);
          onChange(next);
          if (next.length === length && value.length < length) onFilled(next);
        }}
        onSubmitEditing={() => onFilled(value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType={digits ? 'number-pad' : 'default'}
        autoComplete={digits ? 'one-time-code' : 'off'}
        textContentType={digits ? 'oneTimeCode' : 'none'}
        autoCapitalize={digits ? 'none' : 'characters'}
        autoCorrect={false}
        autoFocus={autoFocus}
        maxLength={maxLength + 4}
        submitBehavior="submit"
        caretHidden
        accessibilityLabel={label}
        style={styles.hidden}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  box: {
    flex: 1,
    height: 60,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: { borderColor: color.textMuted },
  active: { borderColor: color.accent, borderWidth: 2 },
  error: { borderColor: color.wrong },
  digit: { fontFamily: font.bold, fontSize: 26, lineHeight: 32, color: color.text },
  caret: { width: 2, height: 26, borderRadius: 1, backgroundColor: color.accent },
  // Covers the boxes so a tap anywhere focuses it; transparent so only the boxes show.
  hidden: { ...StyleSheet.absoluteFill, opacity: 0.01, color: 'transparent' },
});
