import { router } from 'expo-router';
import { Clapperboard, Dices, Music, Smartphone, Smile, type LucideIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useIntro } from '@/components/brand/intro-state';
import { Button } from '@/components/ui/button';
import { T } from '@/components/ui/text';
import { GAMES } from '@/games/registry';
import { TEAM_COLORS } from '@/lib/teams';
import { color, radius, space } from '@/theme/tokens';

type Tile = { Icon: LucideIcon; tint: string; tilt: number; x: number; y: number; size?: number };

const CARDS: { title: string; body: string; tiles: Tile[]; avatars?: boolean }[] = [
  {
    title: 'Pass the phone',
    body: 'Make teams, take turns and shout your answers. One phone is all the party needs.',
    tiles: [{ Icon: Smartphone, tint: '#FFC4A8', tilt: -8, x: 0, y: 0, size: 112 }],
    avatars: true,
  },
  {
    title: 'Pick a game, or roll',
    body: `${GAMES.length} Telugu movie games: emojis, posters, songs and more. Can't choose? Tap the dice on the home screen.`,
    tiles: [
      { Icon: Smile, tint: '#C9B8FF', tilt: -10, x: -78, y: -26 },
      { Icon: Music, tint: '#FFB3D1', tilt: 8, x: 78, y: -34 },
      { Icon: Clapperboard, tint: '#A8EBC9', tilt: 6, x: -58, y: 66 },
      { Icon: Dices, tint: color.accent, tilt: -6, x: 52, y: 58, size: 84 },
    ],
  },
];

/** A soft pastel tile with an icon, in the same style as the home-screen cards. */
function IconTile({ Icon, tint, tilt, x, y, size = 72 }: Tile) {
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: `${tint}22`,
          borderColor: `${tint}44`,
          transform: [{ translateX: x }, { translateY: y }, { rotate: `${tilt}deg` }],
        },
      ]}>
      <Icon size={size * 0.42} color={tint} strokeWidth={2} />
    </View>
  );
}

/** First-launch intro: two swipeable cards, Skip, then home. Never shown again once finished. */
export default function Intro() {
  const { width } = useWindowDimensions();
  const { markSeen } = useIntro();
  const scroller = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState(0);
  const last = page === CARDS.length - 1;

  const finish = () => {
    markSeen();
    router.replace('/welcome');
  };

  const next = () => {
    if (last) finish();
    else scroller.current?.scrollTo({ x: width * (page + 1), animated: true });
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / width);
    if (p !== page) setPage(p);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>{!last && <Button variant="ghost" label="Skip" onPress={finish} />}</View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        style={styles.flex}>
        {CARDS.map((card, i) => (
          <View key={card.title} style={[styles.page, { width }]} accessibilityElementsHidden={i !== page}>
            <View style={styles.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {card.tiles.map((t) => (
                <IconTile key={t.tint} {...t} />
              ))}
              {card.avatars && (
                <View style={styles.avatars}>
                  {TEAM_COLORS.slice(0, 3).map((c, k) => (
                    <View
                      key={c}
                      style={[
                        styles.avatar,
                        { backgroundColor: c, marginLeft: k ? -10 : 0, transform: [{ rotate: `${(k - 1) * 8}deg` }] },
                      ]}>
                      <T variant="bodyStrong" tone="ink">
                        {'BMS'[k]}
                      </T>
                    </View>
                  ))}
                </View>
              )}
            </View>
            <View style={styles.copy}>
              <T variant="display" accessibilityRole="header" style={styles.center}>
                {card.title}
              </T>
              <T variant="body" tone="dim" style={styles.center}>
                {card.body}
              </T>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.bottom}>
        <View style={styles.dots} accessibilityLabel={`Page ${page + 1} of ${CARDS.length}`}>
          {CARDS.map((c, i) => (
            <View key={c.title} style={[styles.dot, i === page && styles.dotOn]} />
          ))}
        </View>
        <Button size="lg" fill label={last ? "Let's go" : 'Next'} onPress={next} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  flex: { flex: 1 },
  top: { height: 56, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: space.md },
  page: { flex: 1, paddingHorizontal: space.xxl, justifyContent: 'center', gap: space.xxxl },
  art: { height: 240, alignItems: 'center', justifyContent: 'center' },
  tile: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  avatars: { position: 'absolute', bottom: 8, flexDirection: 'row' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: color.bg,
  },
  copy: { gap: space.md, alignItems: 'center' },
  center: { textAlign: 'center' },
  bottom: { gap: space.xl, paddingHorizontal: space.xl, paddingBottom: space.lg },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: color.lineStrong },
  dotOn: { width: 22, backgroundColor: color.accent },
});
