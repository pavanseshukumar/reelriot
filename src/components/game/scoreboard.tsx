import { StyleSheet, View } from 'react-native';

import { T } from '@/components/ui/text';
import type { Team } from '@/lib/teams';
import { color, radius, space } from '@/theme/tokens';

import { TeamBadge } from './team-badge';

/** Compact score strip; the active team gets an outline in its own colour. */
export function Scoreboard({ teams, activeId }: { teams: Team[]; activeId?: string | null }) {
  return (
    <View style={styles.row}>
      {teams.map((t) => {
        const active = t.id === activeId;
        return (
          <View
            key={t.id}
            accessibilityLabel={`${t.name}, ${t.score} points${active ? ', playing now' : ''}`}
            style={[styles.cell, active && { borderColor: t.color, backgroundColor: color.surfaceRaised }]}>
            <TeamBadge team={t} size={28} />
            <T variant="number">{t.score}</T>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: space.md,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
});
