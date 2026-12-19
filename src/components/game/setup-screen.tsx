import { Minus, Plus } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { T } from '@/components/ui/text';
import { cleanRounds, ENDLESS, MAX_CUSTOM_ROUNDS, MIN_CUSTOM_ROUNDS, ROUND_PRESETS } from '@/lib/rounds';
import { color, font, radius, space } from '@/theme/tokens';

import { TeamSetup, type TeamDraft } from './team-setup';

/** The "New game" screen every game shares: rules blurb, players, options, Start. */
export function SetupScreen({
  name,
  blurb,
  draft,
  onDraft,
  onStart,
  children,
}: {
  name: string;
  blurb: string;
  draft: TeamDraft;
  onDraft: (d: TeamDraft) => void;
  onStart: () => void;
  children?: ReactNode;
}) {
  return (
    <Screen back kicker="New game" title={name}>
      <T variant="body" tone="dim">
        {blurb}
      </T>
      <TeamSetup value={draft} onChange={onDraft} />
      {children}
      <Button size="hero" label="Start game" fill onPress={onStart} />
    </Screen>
  );
}

/** A labelled row of pill options for a setup screen. */
export function OptionRow<V extends string | number>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: V;
  onChange: (v: V) => void;
  options: readonly { value: V; label: string }[];
}) {
  return (
    <View style={styles.section}>
      <T variant="label" tone="muted">
        {label}
      </T>
      <Segmented label={label} value={value} onChange={onChange} options={options} />
    </View>
  );
}

type RoundChoice = number | 'endless' | 'custom';

/**
 * How many rounds: a few standard numbers, ∞ (play until you end it) or Custom (1–99).
 * `value` is a round count, or 0 for endless.
 */
export function RoundsRow({
  label = 'Rounds',
  value,
  onChange,
  presets = ROUND_PRESETS,
  hint,
}: {
  label?: string;
  value: number;
  onChange: (rounds: number) => void;
  presets?: readonly number[];
  /** What one round means in this game, e.g. "Every team plays once a round." */
  hint?: string;
}) {
  const [custom, setCustom] = useState(() => value !== ENDLESS && !presets.includes(value));
  const [text, setText] = useState(String(value || presets[presets.length - 1]));
  const selected: RoundChoice = custom ? 'custom' : value === ENDLESS ? 'endless' : value;
  const options: { value: RoundChoice; label: string }[] = [
    ...presets.map((n) => ({ value: n as RoundChoice, label: `${n}` })),
    { value: 'endless', label: '∞' },
    { value: 'custom', label: 'Custom' },
  ];

  const pick = (choice: RoundChoice) => {
    if (choice === 'custom') {
      const n = cleanRounds(value || Number(text) || presets[presets.length - 1], presets[0]);
      setCustom(true);
      setText(String(n));
      onChange(n);
      return;
    }
    setCustom(false);
    onChange(choice === 'endless' ? ENDLESS : choice);
  };
  const set = (n: number) => {
    const r = Math.min(MAX_CUSTOM_ROUNDS, Math.max(MIN_CUSTOM_ROUNDS, n));
    setText(String(r));
    onChange(r);
  };

  return (
    <View style={styles.section}>
      <T variant="label" tone="muted">
        {label}
      </T>
      <Segmented label={label} value={selected} onChange={pick} options={options} />
      {custom && (
        <View style={styles.stepper}>
          <IconButton label="One round fewer" onPress={() => set(value - 1)} disabled={value <= MIN_CUSTOM_ROUNDS}>
            <Minus size={20} color={color.text} />
          </IconButton>
          <TextInput
            value={text}
            onChangeText={(t) => {
              const digits = t.replace(/[^0-9]/g, '').slice(0, 2);
              setText(digits);
              if (Number(digits) >= MIN_CUSTOM_ROUNDS) onChange(cleanRounds(digits));
            }}
            onBlur={() => set(Number(text) || MIN_CUSTOM_ROUNDS)}
            keyboardType="number-pad"
            maxLength={2}
            selectTextOnFocus
            accessibilityLabel={`${label}: custom number, ${MIN_CUSTOM_ROUNDS} to ${MAX_CUSTOM_ROUNDS}`}
            style={styles.number}
          />
          <IconButton label="One round more" onPress={() => set(value + 1)} disabled={value >= MAX_CUSTOM_ROUNDS}>
            <Plus size={20} color={color.text} />
          </IconButton>
        </View>
      )}
      {(value === ENDLESS || !!hint) && (
        <T variant="caption" tone="muted">
          {value === ENDLESS ? 'Keeps going until you end the game.' : hint}
        </T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  number: {
    width: 72,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.surface,
    color: color.text,
    fontFamily: font.bold,
    fontSize: 20,
    textAlign: 'center',
  },
});
