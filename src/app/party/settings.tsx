import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { useParty } from '@/components/party/party-provider';
import { SettingsForm } from '@/components/party/settings-form';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { space } from '@/theme/tokens';

/** The host changes the room's game and options from the lobby. Every change goes to the room at once. */
export default function PartySettings() {
  const { room, isHost, updateSettings } = useParty();
  // (Coming from the final results the room is still turning back into a lobby on the first render.)
  const gone = !room || !isHost || room.phase === 'playing' || room.phase === 'results';

  // Nothing to edit any more (room closed, or the game started): back to the room.
  useEffect(() => {
    if (gone) router.back();
  }, [gone]);

  if (gone) return null;

  return (
    <Screen
      back
      kicker="Your room"
      title="Game settings"
      footer={
        <View style={styles.footer}>
          <Button size="hero" fill label="Done" onPress={() => router.back()} />
        </View>
      }>
      <SettingsForm
        settings={room.settings}
        onChange={updateSettings}
        onPickGame={(game) => updateSettings({ game })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: space.xl, paddingBottom: space.md, paddingTop: space.sm },
});
