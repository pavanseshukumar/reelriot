import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { color, radius, space } from '@/theme/tokens';

const NOTCH = 11;
const DASHES = 22;
const CORNER = radius.xl;

/**
 * The ticket outline: a rounded card with a half-circle bitten out of each side at `tearY`.
 * Drawn as one path, so the border follows the notches instead of running straight past them.
 * Inset by half the stroke so the line isn't clipped at the edges.
 */
export function ticketPath(width: number, height: number, tearY: number | null, r = CORNER, n = NOTCH): string {
  const s = 0.5;
  const w = width - s;
  const h = height - s;
  const right = tearY == null ? `V ${h - r}` : `V ${tearY - n} A ${n} ${n} 0 0 0 ${w} ${tearY + n} V ${h - r}`;
  const left = tearY == null ? `V ${s + r}` : `V ${tearY + n} A ${n} ${n} 0 0 0 ${s} ${tearY - n} V ${s + r}`;
  return [
    `M ${s + r} ${s}`,
    `H ${w - r}`,
    `A ${r} ${r} 0 0 1 ${w} ${s + r}`,
    right,
    `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
    `H ${s + r}`,
    `A ${r} ${r} 0 0 1 ${s} ${h - r}`,
    left,
    `A ${r} ${r} 0 0 1 ${s + r} ${s}`,
    'Z',
  ].join(' ');
}

/**
 * A cinema ticket: a card split by a perforated tear line with notches cut into both edges.
 * `bottom` is the stub; leave it out for a plain card with the same look.
 */
export function Ticket({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [topHeight, setTopHeight] = useState(0);
  const hasStub = bottom != null;
  const tearY = hasStub ? topHeight + NOTCH : null;

  return (
    <View onLayout={(e) => setSize(e.nativeEvent.layout)}>
      {size.width > 0 && (
        <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
          <Path
            d={ticketPath(size.width, size.height, tearY)}
            fill={color.surface}
            stroke={color.line}
            strokeWidth={1}
          />
        </Svg>
      )}
      <View style={styles.pad} onLayout={(e) => setTopHeight(e.nativeEvent.layout.height)}>
        {top}
      </View>
      {hasStub && (
        <>
          <View style={styles.tear} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {Array.from({ length: DASHES }, (_, i) => (
              <View key={i} style={styles.dash} />
            ))}
          </View>
          <View style={styles.pad}>{bottom}</View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space.xl, gap: space.md },
  tear: {
    height: NOTCH * 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: NOTCH * 2 + space.xs,
  },
  dash: { width: 6, height: 1.5, borderRadius: 1, backgroundColor: color.lineStrong },
});
