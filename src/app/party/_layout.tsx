import { Stack } from 'expo-router';

import { PartyProvider } from '@/components/party/party-provider';
import { color } from '@/theme/tokens';

/** Party mode keeps one room alive across its screens (hub, host, join, room). */
export default function PartyLayout() {
  return (
    <PartyProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
        <Stack.Screen name="room" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack>
    </PartyProvider>
  );
}
