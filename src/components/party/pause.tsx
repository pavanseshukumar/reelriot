import { Pause, Play } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Button } from '@/components/ui/button';
import { T } from '@/components/ui/text';
import type { Room } from '@/party/room';
import { color, radius, space } from '@/theme/tokens';

/** Who paused, and the host's Resume button. Everyone else waits for the host. */
export function PausedCard({ room, me, onResume }: { room: Room; me: string; onResume: () => void }) {
  const isHost = room.hostId === me;
  const by = room.pausedBy === me ? 'You' : (room.players.find((p) => p.id === room.pausedBy)?.name ?? 'Someone');
  const hostName = room.players.find((p) => p.id === room.hostId)?.name ?? 'the host';
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <View style={styles.icon}>
        <Pause size={28} color={color.accent} />
      </View>
      <T variant="display">Paused</T>
      <T variant="body" tone="dim" style={styles.center}>
        {by} paused the game. The clock is stopped for everyone.
      </T>
      {isHost ? (
        <Button size="lg" label="Resume" icon={<Play size={18} color={color.accentInk} />} onPress={onResume} />
      ) : (
        <T variant="caption" tone="muted" style={styles.center}>
          Waiting for {hostName} to resume
        </T>
      )}
    </View>
  );
}

/** The pause card over whatever is on screen, hiding it. */
export function PausedOverlay(props: { room: Room; me: string; onResume: () => void }) {
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(180)} style={styles.overlay}>
      <PausedCard {...props} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: `${color.bg}F2`,
    justifyContent: 'center',
    paddingHorizontal: space.xl,
  },
  card: {
    alignItems: 'center',
    gap: space.md,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${color.accent}1F`,
  },
  center: { textAlign: 'center' },
});
