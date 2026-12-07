import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useProfile } from '@/components/profile/profile-provider';
import { gameInfo } from '@/components/party/game-screens';
import { useParty } from '@/components/party/party-provider';
import { SettingsForm } from '@/components/party/settings-form';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { DEFAULT_SETTINGS, settingsFor, type Settings } from '@/party/room';
import { space } from '@/theme/tokens';

/** The host's choices before the room opens: which game, solo or teams, how many rounds, how fast. */
export default function HostParty() {
  const { name } = useProfile();
  const { host } = useParty();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const info = gameInfo(settings.game);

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
      <SettingsForm
        settings={settings}
        onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
        onPickGame={(slug) => setSettings((s) => settingsFor(slug, s))}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: space.xl, paddingBottom: space.md, paddingTop: space.sm },
});
