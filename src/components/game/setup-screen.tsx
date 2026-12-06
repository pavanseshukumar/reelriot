import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { T } from '@/components/ui/text';
import { space } from '@/theme/tokens';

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

const styles = StyleSheet.create({
  section: { gap: space.sm },
});
