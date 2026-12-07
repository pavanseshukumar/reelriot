import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { Avatar } from '@/components/profile/avatar';
import { useProfile } from '@/components/profile/profile-provider';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { isName, NAME_MAX } from '@/lib/profile';
import { color, font, radius, space } from '@/theme/tokens';

/**
 * Picks the player's name. Shown once after the intro (the home screen waits for a name), and again
 * from the home avatar with ?edit=1 to change it. There are no accounts: the name lives on this phone.
 */
export default function Welcome() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const editing = edit === '1';
  const { name, setName } = useProfile();
  const [draft, setDraft] = useState(name ?? '');

  // Onboarding: once there is a name, go home.
  useEffect(() => {
    if (!editing && name) router.replace('/');
  }, [editing, name]);

  const save = () => {
    if (!isName(draft)) return;
    setName(draft);
    if (editing) router.back();
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen back={editing} kicker={editing ? 'Profile' : 'One last thing'} title={editing ? 'Your name' : 'Welcome'}>
        <Animated.View entering={FadeIn.duration(300)} style={styles.avatar}>
          <Avatar name={draft || null} size={96} />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(350)} style={styles.form}>
          <T variant="display" style={styles.center}>
            {editing ? 'Change your name' : 'What should we call you?'}
          </T>
          <T variant="body" tone="dim" style={styles.center}>
            This is how you show up in the app and in party rooms. You can change it any time.
          </T>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={save}
            placeholder="Your name"
            placeholderTextColor={color.textMuted}
            maxLength={NAME_MAX}
            autoCapitalize="words"
            autoComplete="nickname"
            textContentType="nickname"
            returnKeyType="done"
            autoFocus
            accessibilityLabel="Your name"
            style={styles.input}
          />
          <Button size="lg" fill label={editing ? 'Save' : 'Continue'} disabled={!isName(draft)} onPress={save} />

        </Animated.View>
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.bg },
  avatar: { alignItems: 'center', paddingTop: space.xxl, paddingBottom: space.sm },
  form: { gap: space.lg },
  center: { textAlign: 'center' },
  input: {
    height: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.surface,
    paddingHorizontal: space.lg,
    color: color.text,
    fontFamily: font.semibold,
    fontSize: 18,
    textAlign: 'center',
  },
});
