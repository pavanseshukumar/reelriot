import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Avatar } from './avatar';
import { useProfile } from './profile-provider';

/** The player's avatar beside the home title. It opens the name editor. */
export function AccountButton() {
  const { name } = useProfile();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name ?? 'Player'}, change name`}
      hitSlop={8}
      onPress={() => router.push('/welcome?edit=1')}
      style={({ pressed }) => [styles.wrap, pressed && styles.pressed]}>
      <Avatar name={name} size={44} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 22 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.95 }] },
});
