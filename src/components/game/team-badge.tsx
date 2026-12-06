import { StyleSheet, View } from 'react-native';

import { T } from '@/components/ui/text';
import { inkOn, type Team } from '@/lib/teams';
import { font } from '@/theme/tokens';

/** Avatar: the team's first letter on its colour. */
export function TeamBadge({ team, size = 36 }: { team: Pick<Team, 'name' | 'color'>; size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[styles.base, { width: size, height: size, borderRadius: size / 2, backgroundColor: team.color }]}>
      <T style={{ color: inkOn(team.color), fontFamily: font.bold, fontSize: size * 0.44 }}>
        {team.name.trim().charAt(0).toUpperCase() || '?'}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
});
