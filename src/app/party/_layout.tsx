import { Stack } from 'expo-router';

import { PartyProvider } from '@/components/party/party-provider';
import { color } from '@/theme/tokens';

/** An invite link opens on top of the hub, so back from it lands somewhere sensible. */
export const unstable_settings = { anchor: 'index' };

/** Party mode keeps one room alive across its screens (hub, host, join, room, settings). */
export default function PartyLayout() {
  return (
    <PartyProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
        <Stack.Screen name="room" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack>
    </PartyProvider>
  );
}
