import { Minus, Plus } from 'lucide-react-native';
import { StyleSheet, TextInput, View } from 'react-native';

import { IconButton } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { T } from '@/components/ui/text';
import { DEFAULT_TEAM_NAMES, MAX_TEAMS, MIN_TEAMS, SOLO_NAME, TEAM_COLORS, type Mode } from '@/lib/teams';
import { color, font, radius, space } from '@/theme/tokens';

import { TeamBadge } from './team-badge';

export type TeamDraft = { mode: Mode; names: string[] };

export function draftFromTeams(mode: Mode, names: string[]): TeamDraft {
  const list = mode === 'teams' && names.length >= MIN_TEAMS ? names : DEFAULT_TEAM_NAMES.slice(0, MIN_TEAMS);
  return { mode, names: [...list] };
}

/** Solo / Teams switch plus 2–6 editable team names. */
export function TeamSetup({
  value,
  onChange,
  accent = color.accent,
}: {
  value: TeamDraft;
  onChange: (v: TeamDraft) => void;
  accent?: string;
}) {
  const { mode, names } = value;
  const setName = (i: number, name: string) => onChange({ mode, names: names.map((n, j) => (j === i ? name : n)) });
  const add = () => names.length < MAX_TEAMS && onChange({ mode, names: [...names, DEFAULT_TEAM_NAMES[names.length]] });
  const remove = () => names.length > MIN_TEAMS && onChange({ mode, names: names.slice(0, -1) });

  return (
    <View style={styles.wrap}>
      <T variant="label" tone="muted">
        Who&apos;s playing
      </T>
      <Segmented
        label="Players"
        accent={accent}
        value={mode}
        onChange={(m) => onChange({ mode: m, names })}
        options={[
          { value: 'teams', label: 'Teams' },
          { value: 'solo', label: 'Solo' },
        ]}
      />

      {mode === 'solo' ? (
        <View style={styles.row}>
          <TeamBadge team={{ name: SOLO_NAME, color: TEAM_COLORS[0] }} />
          <T variant="bodyStrong">{SOLO_NAME}: no steals, no passing</T>
        </View>
      ) : (
        <>
          {names.map((name, i) => (
            <View key={i} style={styles.row}>
              <TeamBadge team={{ name: name || DEFAULT_TEAM_NAMES[i], color: TEAM_COLORS[i] }} />
              <TextInput
                value={name}
                onChangeText={(t) => setName(i, t)}
                placeholder={DEFAULT_TEAM_NAMES[i]}
                placeholderTextColor={color.textMuted}
                maxLength={24}
                accessibilityLabel={`Team ${i + 1} name`}
                style={styles.input}
              />
            </View>
          ))}
          <View style={styles.stepper}>
            <IconButton label="Remove a team" onPress={remove} disabled={names.length <= MIN_TEAMS}>
              <Minus size={20} color={color.text} />
            </IconButton>
            <T variant="number" accessibilityLabel={`${names.length} teams`}>
              {names.length} teams
            </T>
            <IconButton label="Add a team" onPress={add} disabled={names.length >= MAX_TEAMS}>
              <Plus size={20} color={color.text} />
            </IconButton>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  input: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.surface,
    paddingHorizontal: space.lg,
    color: color.text,
    fontFamily: font.semibold,
    fontSize: 16,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.lg, alignSelf: 'center', marginTop: space.xs },
});
