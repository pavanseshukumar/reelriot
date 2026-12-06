import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { useAuth } from './auth-provider';
import { Avatar } from './avatar';
import { useProfile } from './profile-provider';

/**
 * The player's avatar beside the home title. It opens the account page: sign in there as a guest, or
 * see the account and sign out when signed in. Filled when signed in, outlined for guests.
 */
export function AccountButton() {
  const { name } = useProfile();
  const { email } = useAuth();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={email ? `Account: ${name ?? email}` : `${name ?? 'Guest'}, sign in`}
      hitSlop={8}
      onPress={() => router.push('/sign-in')}
      style={({ pressed }) => [styles.wrap, pressed && styles.pressed]}>
      <Avatar name={name} size={44} filled={!!email} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 22 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.95 }] },
});
