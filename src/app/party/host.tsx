import { router } from 'expo-router';
import { Check, ChevronDown, Minus, Plus, Users, User, Wifi, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useProfile } from '@/components/profile/profile-provider';
import { OptionRow } from '@/components/game/setup-screen';
import { gameInfo } from '@/components/party/game-screens';
import { useParty } from '@/components/party/party-provider';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { T } from '@/components/ui/text';
import { GROUPS } from '@/games/registry';
import { clampRounds, MAX_ROUNDS, MIN_ROUNDS, PARTY_GAMES, partyGame, type PartyGame } from '@/party/games';
import { DEFAULT_SETTINGS, settingsFor, TEAM_COUNT_OPTIONS, type Settings } from '@/party/room';
import { color, radius, space } from '@/theme/tokens';

/** The host's choices before the room opens: which game, solo or teams, how many rounds, how fast. */
export default function HostParty() {
  const { name } = useProfile();
  const { host } = useParty();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [picking, setPicking] = useState(false);
  const set = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  const game = partyGame(settings.game) ?? PARTY_GAMES[0];
  const info = gameInfo(game.slug);

  const create = () => {
    host(name ?? 'Host', settings);
    router.replace('/party/room');
  };

  return (
    <Screen
      back
      kicker="Party mode"
      title="Host a party"
      footer={
        <View style={styles.footer}>
          <Button size="hero" fill label={`Open the room · ${info.name}`} onPress={create} />
        </View>
      }>
      <View style={styles.section}>
        <T variant="label" tone="muted">
          Game
        </T>
        <GameField game={game} onPress={() => setPicking(true)} />
      </View>
      <GamePicker
        open={picking}
        selected={settings.game}
        onClose={() => setPicking(false)}
        onPick={(slug) => {
          setSettings((s) => settingsFor(slug, s));
          setPicking(false);
        }}
      />

      <View style={styles.section}>
        <T variant="label" tone="muted">
          Play as
        </T>
        <View style={styles.modes}>
          <ModeCard
            Icon={User}
            title="Solo"
            body="Everyone for themselves"
            selected={settings.mode === 'solo'}
            onPress={() => set({ mode: 'solo' })}
          />
          <ModeCard
            Icon={Users}
            title="Teams"
            body="Split into sides"
            selected={settings.mode === 'teams'}
            onPress={() => set({ mode: 'teams' })}
          />
        </View>
      </View>

      {settings.mode === 'teams' && (
        <OptionRow
          label="Teams"
          value={settings.teamCount}
          onChange={(teamCount) => set({ teamCount })}
          options={TEAM_COUNT_OPTIONS.map((n) => ({ value: n, label: `${n} teams` }))}
        />
      )}
      <RoundsStepper value={settings.rounds} onChange={(rounds) => set({ rounds })} />
      {game.times.length > 0 && (
        <OptionRow
          label="Clock"
          value={settings.seconds}
          onChange={(seconds) => set({ seconds })}
          options={game.times.map((n) => ({ value: n, label: `${n} s` }))}
        />
      )}
    </Screen>
  );
}

/** The chosen game, with how it plays. Tap to pick another. */
function GameField({ game, onPress }: { game: PartyGame; onPress: () => void }) {
  const info = gameInfo(game.slug);
  const Icon = info.icon;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Game: ${info.name}. ${game.how}`}
      accessibilityHint="Opens the list of games"
      onPress={onPress}
      style={({ pressed }) => [styles.field, pressed && styles.pressed]}>
      <View style={styles.fieldTop}>
        <View style={styles.fieldIcon}>
          <Icon size={20} color={color.accent} />
        </View>
        <T variant="title" numberOfLines={1} style={styles.flex}>
          {info.name}
        </T>
        <View style={styles.change}>
          <T variant="caption" tone="muted">
            Change
          </T>
          <ChevronDown size={16} color={color.textMuted} />
        </View>
      </View>
      <T variant="body" tone="dim">
        {game.how}
      </T>
      {!info.offline && (
        <View style={styles.netRow}>
          <Wifi size={14} color={color.textMuted} />
          <T variant="caption" tone="muted">
            Loads songs or posters, so every phone needs internet
          </T>
        </View>
      )}
    </Pressable>
  );
}

/** Every party game, grouped as on the hub. */
function GamePicker(props: { open: boolean; selected: string; onClose: () => void; onPick: (slug: string) => void }) {
  const { open, selected, onClose, onPick } = props;
  const { height } = useWindowDimensions();
  return (
    <Sheet open={open} onClose={onClose} title="Pick a game">
      <ScrollView style={{ maxHeight: height * 0.6 }} contentContainerStyle={styles.list}>
        {GROUPS.map((g) => (
          <View key={g.id} style={styles.listGroup}>
            <T variant="label" tone="muted">
              {g.title}
            </T>
            {PARTY_GAMES.filter((p) => gameInfo(p.slug).group === g.id).map((p) => {
              const info = gameInfo(p.slug);
              const Icon = info.icon;
              const on = p.slug === selected;
              return (
                <Pressable
                  key={p.slug}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${info.name}. ${p.how}`}
                  onPress={() => onPick(p.slug)}
                  style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && styles.pressed]}>
                  <Icon size={20} color={on ? color.accent : color.textMuted} />
                  <T variant="bodyStrong" style={[styles.flex, { color: on ? color.text : color.textDim }]}>
                    {info.name}
                  </T>
                  {on && <Check size={18} color={color.accent} />}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </Sheet>
  );
}

/** Any number of rounds, one at a time. */
function RoundsStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const step = (by: number) => onChange(clampRounds(value + by));
  return (
    <View style={styles.section}>
      <T variant="label" tone="muted">
        Rounds
      </T>
      <View style={styles.stepper}>
        <IconButton label="One round fewer" onPress={() => step(-1)} disabled={value <= MIN_ROUNDS}>
          <Minus size={20} color={color.text} />
        </IconButton>
        <View style={styles.stepperValue} accessibilityLiveRegion="polite">
          <T variant="title">{value}</T>
          <T variant="caption" tone="muted">
            {value === 1 ? 'round' : 'rounds'}
          </T>
        </View>
        <IconButton label="One round more" onPress={() => step(1)} disabled={value >= MAX_ROUNDS}>
          <Plus size={20} color={color.text} />
        </IconButton>
      </View>
    </View>
  );
}

function ModeCard(props: { Icon: LucideIcon; title: string; body: string; selected: boolean; onPress: () => void }) {
  const { Icon, title, body, selected, onPress } = props;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${body}`}
      onPress={onPress}
      style={({ pressed }) => [styles.mode, selected && styles.modeOn, pressed && styles.pressed]}>
      <Icon size={24} color={selected ? color.accent : color.textDim} />
      <T variant="title" style={{ color: selected ? color.text : color.textDim }}>
        {title}
      </T>
      <T variant="caption" tone="muted">
        {body}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: space.sm },
  footer: { paddingHorizontal: space.xl, paddingBottom: space.md, paddingTop: space.sm },
  field: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.surface,
  },
  fieldTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  fieldIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${color.accent}1F`,
  },
  change: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  list: { gap: space.lg, paddingBottom: space.sm },
  listGroup: { gap: space.xs },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionOn: { borderColor: color.accent, backgroundColor: `${color.accent}14` },
  netRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs },
  modes: { flexDirection: 'row', gap: space.md },
  mode: {
    flex: 1,
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  modeOn: { borderColor: color.accent, backgroundColor: `${color.accent}12` },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  stepperValue: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  pressed: { opacity: 0.85 },
});
