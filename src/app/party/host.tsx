import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AliasField, usePartyAlias } from '@/components/party/alias-field';
import { gameInfo } from '@/components/party/game-screens';
import { useParty } from '@/components/party/party-provider';
import { SettingsForm } from '@/components/party/settings-form';
import { Button } from '@/components/ui/button';
import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { Screen } from '@/components/ui/screen';
import { DEFAULT_SETTINGS, settingsFor, type Settings } from '@/party/room';
import { color, space } from '@/theme/tokens';

/** The host's choices before the room opens: which game, solo or teams, how many rounds, how fast. */
export default function HostParty() {
  const alias = usePartyAlias();
  const { host } = useParty();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const info = gameInfo(settings.game);

  const create = () => {
    alias.remember();
    host(alias.playAs, settings);
    router.replace('/party/room');
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen
        back
        kicker="Party mode"
        title="Host a party"
        footer={
          <View style={styles.footer}>
            <Button size="hero" fill label={`Open the room · ${info.name}`} onPress={create} />
          </View>
        }>
        <AliasField party={alias} />
        <SettingsForm
          settings={settings}
          onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onPickGame={(slug) => setSettings((s) => settingsFor(slug, s))}
        />
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.bg },
  footer: { paddingHorizontal: space.xl, paddingBottom: space.md, paddingTop: space.sm },
});
