import { router } from 'expo-router';
import { ChevronRight, PartyPopper, Smartphone, Ticket, Trophy, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { color, radius, space } from '@/theme/tokens';

const STEPS: { Icon: LucideIcon; text: string }[] = [
  { Icon: Ticket, text: 'The host picks a game and shares a 4-letter room code' },
  { Icon: Smartphone, text: 'Everyone plays the same puzzle on their own phone, at the same time' },
  { Icon: Trophy, text: 'Scores add up round by round. Solo or in teams' },
];

/** Party mode's front door: host a room, or join one with a code. */
export default function PartyHub() {
  return (
    <Screen back kicker="Play together, anywhere" title="Party mode">
      <Animated.View entering={FadeInDown.duration(320)} style={styles.choices}>
        <Choice
          primary
          Icon={PartyPopper}
          title="Host a party"
          body="Make a room, pick a game and invite friends."
          onPress={() => router.push('/party/host')}
        />
        <Choice
          Icon={Ticket}
          title="Join a party"
          body="Got a code from a friend? Jump in."
          onPress={() => router.push('/party/join')}
        />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(320)} style={styles.steps}>
        <T variant="label" tone="muted">
          How it works
        </T>
        {STEPS.map(({ Icon, text }, i) => (
          <View key={i} style={styles.step}>
            <View style={styles.stepIcon}>
              <Icon size={18} color={color.textDim} />
            </View>
            <T variant="body" tone="dim" style={styles.flex}>
              {text}
            </T>
          </View>
        ))}
      </Animated.View>
    </Screen>
  );
}

function Choice({
  Icon,
  title,
  body,
  onPress,
  primary = false,
}: {
  Icon: LucideIcon;
  title: string;
  body: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const ink = primary ? color.accentInk : color.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, primary ? styles.primary : styles.secondary, pressed && styles.pressed]}>
      <View style={[styles.choiceIcon, primary ? styles.iconOnCoral : styles.iconOnDark]}>
        <Icon size={26} color={primary ? color.accentInk : color.accent} strokeWidth={2} />
      </View>
      <View style={styles.flex}>
        <T variant="title" style={{ color: ink }}>
          {title}
        </T>
        <T variant="body" style={{ color: primary ? `${color.accentInk}CC` : color.textDim }}>
          {body}
        </T>
      </View>
      <ChevronRight size={22} color={primary ? color.accentInk : color.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  choices: { gap: space.md, paddingTop: space.sm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.xl,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  primary: { backgroundColor: color.accent, borderColor: color.accent },
  secondary: { backgroundColor: color.surface, borderColor: color.line },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  choiceIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  iconOnCoral: { backgroundColor: 'rgba(31,10,6,0.12)', transform: [{ rotate: '-6deg' }] },
  iconOnDark: { backgroundColor: `${color.accent}1F`, transform: [{ rotate: '5deg' }] },
  steps: { gap: space.md, paddingTop: space.xxl },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceRaised,
  },
});
