import { router } from 'expo-router';
import { Wifi } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { T } from '@/components/ui/text';
import { GAMES, type GameInfo } from '@/games/registry';
import { color, radius, space } from '@/theme/tokens';

type Filter = 'all' | 'offline' | 'ready';

export default function Hub() {
  const [filter, setFilter] = useState<Filter>('all');
  const featured = GAMES[0];
  const list = GAMES.slice(1).filter((g) =>
    filter === 'offline' ? g.offline : filter === 'ready' ? g.href != null : true,
  );

  return (
    <Screen>
      <View style={styles.header}>
        <T variant="label" tone="gold">
          Tonight&apos;s show
        </T>
        <T variant="hero" accessibilityRole="header">
          ReelRiot
        </T>
        <T variant="body" tone="dim">
          Telugu movie party games. Pass the phone, start the riot.
        </T>
      </View>

      <Segmented
        label="Filter games"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All games' },
          { value: 'offline', label: 'Offline' },
          { value: 'ready', label: 'Playable now' },
        ]}
      />

      <View style={styles.featured}>
        <View style={styles.bulbs} accessibilityElementsHidden importantForAccessibility="no">
          {[1, 0.6, 0.3].map((o) => (
            <View key={o} style={[styles.bulb, { opacity: o }]} />
          ))}
        </View>
        <T variant="label" tone="muted">
          Now showing
        </T>
        <T variant="display">{featured.name}</T>
        <T variant="body" tone="dim">
          {featured.tagline}
        </T>
        <Button
          size="lg"
          label="Play now"
          style={styles.playBtn}
          onPress={() => featured.href && router.push(featured.href)}
        />
      </View>

      <View style={styles.grid}>
        {list.map((g) => (
          <GameCard key={g.slug} game={g} />
        ))}
      </View>
    </Screen>
  );
}

function GameCard({ game }: { game: GameInfo }) {
  const ready = game.href != null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${game.name}. ${ready ? game.tagline : 'Coming soon'}`}
      accessibilityState={{ disabled: !ready }}
      disabled={!ready}
      onPress={() => game.href && router.push(game.href)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <T variant="title" numberOfLines={2} style={!ready && styles.soonTitle}>
        {game.name}
      </T>
      <View style={styles.metaRow}>
        {!game.offline && <Wifi size={12} color={color.textMuted} accessibilityElementsHidden />}
        <T variant="caption" tone="muted" numberOfLines={1} style={styles.flex}>
          {ready ? game.meta : 'Coming soon'}
        </T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.xs, paddingTop: space.xl },
  featured: {
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  bulbs: { flexDirection: 'row', gap: 6 },
  bulb: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.gold },
  playBtn: { alignSelf: 'flex-start', marginTop: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 96,
    justifyContent: 'space-between',
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  soonTitle: { color: color.textMuted },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flex: { flex: 1 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
});
