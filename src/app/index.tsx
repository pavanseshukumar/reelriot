import { Redirect, router } from 'expo-router';
import { Wifi } from 'lucide-react-native';
import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccountButton } from '@/components/profile/account-button';
import { useProfile } from '@/components/profile/profile-provider';
import { useIntro } from '@/components/brand/intro-state';
import { useLandedStyle, useRevealStyle, useSplash } from '@/components/brand/splash-state';
import { DiceButton } from '@/components/hub/dice-button';
import { PartyBanner } from '@/components/hub/party-banner';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { GAMES, GROUPS, type GameInfo } from '@/games/registry';
import { color, radius, space } from '@/theme/tokens';

/** Soft pastel tints for the icon tiles, cycled so neighbours never match. */
const TINTS = ['#C9B8FF', '#FFB3D1', '#A8EBC9', '#A9D8FF', '#FFE79A', '#FFC4A8'] as const;

const playable = GAMES.filter((g) => g.href != null);

/** Rises into view as the splash hands over to the home screen. Lower orders come first. */
function Reveal({ order, style, children }: { order: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reveal = useRevealStyle(order);
  return <Animated.View style={[style, reveal]}>{children}</Animated.View>;
}

function surprise() {
  const game = playable[Math.floor(Math.random() * playable.length)];
  if (game?.href) router.push(game.href);
}

export default function Hub() {
  const insets = useSafeAreaInsets();
  const { seen } = useIntro();
  const { name } = useProfile();
  const { registerTitle } = useSplash();
  const title = useRef<ComponentRef<typeof View>>(null);
  const landed = useLandedStyle();
  let n = 0;

  // Let the splash measure the title when it needs to, so its own title can glide exactly onto it.
  useEffect(() => {
    registerTitle((done) => {
      if (!title.current) return done(null);
      title.current.measureInWindow((x, y) => done({ x, y }));
    });
    return () => registerTitle(null);
  }, [registerTitle]);

  if (!seen) return <Redirect href="/intro" />;
  if (!name) return <Redirect href="/welcome" />;

  return (
    <View style={styles.flex}>
      <Screen>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Animated.View ref={title} collapsable={false} style={landed}>
              <T variant="hero" accessibilityRole="header">
                Reel
                <T variant="hero" tone="accent">
                  Riot
                </T>
              </T>
            </Animated.View>
            <Reveal order={0}>
              <AccountButton />
            </Reveal>
          </View>
          <Reveal order={0}>
            <T variant="body" tone="dim">
              Telugu movie party games. Pick one, pass the phone.
            </T>
          </Reveal>
        </View>

        <Reveal order={0.5}>
          <PartyBanner />
        </Reveal>

        {GROUPS.map((group, gi) => {
          const games = GAMES.filter((g) => g.group === group.id);
          return (
            <Reveal key={group.id} order={gi + 1} style={styles.section}>
              <View style={styles.sectionHead}>
                <T variant="label" tone="accent">
                  {group.title}
                </T>
                <T variant="caption" tone="muted">
                  {group.blurb}
                </T>
              </View>
              <View style={styles.grid}>
                {games.map((g, k) => {
                  const i = n++;
                  const wide = games.length % 2 === 1 && k === games.length - 1;
                  return (
                    <GameCard key={g.slug} game={g} wide={wide} tint={TINTS[i % TINTS.length]} tilt={i % 2 ? 6 : -6} />
                  );
                })}
              </View>
            </Reveal>
          );
        })}

        <Reveal order={4} style={styles.legend}>
          <Wifi size={12} color={color.textMuted} />
          <T variant="caption" tone="muted">
            needs internet. Everything else works offline.
          </T>
        </Reveal>
        {/* Room so the floating button never covers the last card. */}
        <View style={styles.fabSpace} />
      </Screen>

      <Reveal order={4} style={[styles.fabWrap, { bottom: insets.bottom + space.lg }]}>
        <DiceButton onRolled={surprise} />
      </Reveal>
    </View>
  );
}

/** A lone last card in a section spans both columns, so it lies flat: icon beside the text. */
function GameCard({ game, tint, tilt, wide }: { game: GameInfo; tint: string; tilt: number; wide?: boolean }) {
  const ready = game.href != null;
  const Icon = game.icon;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${game.name}. ${ready ? game.tagline : 'Coming soon'}${game.offline ? '' : ' Needs internet.'}`}
      accessibilityState={{ disabled: !ready }}
      disabled={!ready}
      onPress={() => game.href && router.push(game.href)}
      style={({ pressed }) => [styles.card, wide && styles.wide, pressed && styles.pressed, !ready && styles.soon]}>
      <View style={[styles.cardTop, wide && styles.wideTop]}>
        <View
          style={[
            styles.tile,
            {
              backgroundColor: `${tint}1F`,
              transform: [{ rotate: `${tilt}deg` }],
            },
          ]}>
          <Icon size={20} color={tint} strokeWidth={2.2} />
        </View>
        {!game.offline && !wide && <Wifi size={12} color={color.textMuted} />}
      </View>
      <View style={[styles.cardText, wide && styles.flex]}>
        <T variant="title" numberOfLines={2} style={styles.cardTitle}>
          {game.name}
        </T>
        <T variant="caption" tone="muted" numberOfLines={1}>
          {ready ? game.meta : 'Coming soon'}
        </T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.xs, paddingTop: space.xxl },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  fabSpace: { height: 80 },
  fabWrap: { position: 'absolute', right: space.xl },
  section: { gap: space.md, marginTop: space.sm },
  sectionHead: { gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 124,
    justifyContent: 'space-between',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  wide: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 0,
    gap: space.lg,
  },
  wideTop: { alignItems: 'center' },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  tile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { gap: 2 },
  cardTitle: { fontSize: 18, lineHeight: 22 },
  soon: { opacity: 0.5 },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: space.sm,
  },
  flex: { flex: 1 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
});
