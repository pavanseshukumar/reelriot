import { StyleSheet, View } from 'react-native';

import { T } from '@/components/ui/text';
import { remainingMs, type Clock } from '@/lib/clock';
import { color, font, radius } from '@/theme/tokens';

/** Big seconds readout and a draining bar; goes red in the last 5 seconds. */
export function TurnTimer({ clock, now, accent = color.accent }: { clock: Clock; now: number; accent?: string }) {
  const ms = remainingMs(clock, now);
  const secs = Math.ceil(ms / 1000);
  const frac = clock.durationMs ? ms / clock.durationMs : 0;
  const urgent = clock.status === 'running' && secs <= 5;
  const tint = urgent ? color.wrong : accent;

  return (
    <View style={styles.wrap} accessibilityRole="timer" accessibilityLabel={`${secs} seconds left`}>
      <T style={[styles.secs, { color: urgent ? '#FCA5A5' : color.text }]}>{secs}</T>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(0, Math.min(1, frac)) * 100}%`, backgroundColor: tint }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-end', gap: 6, minWidth: 96 },
  secs: { fontFamily: font.bold, fontSize: 48, lineHeight: 52, fontVariant: ['tabular-nums'] },
  track: { width: 96, height: 6, borderRadius: radius.pill, backgroundColor: color.line, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
