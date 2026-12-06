import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { useAuth } from '@/components/auth/auth-provider';
import { Avatar } from '@/components/auth/avatar';
import { useProfile } from '@/components/auth/profile-provider';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { isName, NAME_MAX } from '@/lib/profile';
import { color, font, radius, space } from '@/theme/tokens';

/**
 * Picks the player's name. Shown once after the intro (the home screen waits for a name), and again
 * from the account page with ?edit=1 to change it. From onboarding the player can also sign in instead.
 */
export default function Welcome() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const editing = edit === '1';
  const { name, setName } = useProfile();
  const { available, email } = useAuth();
  const [draft, setDraft] = useState(name ?? '');

  // Onboarding: once there is a name (typed here, or brought back by signing in), go home.
  useEffect(() => {
    if (!editing && name) router.replace('/');
  }, [editing, name]);

  const save = () => {
    if (!isName(draft)) return;
    setName(draft);
    if (editing) router.back();
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen back={editing} kicker={editing ? 'Account' : 'One last thing'} title={editing ? 'Your name' : 'Welcome'}>
        <Animated.View entering={FadeIn.duration(300)} style={styles.avatar}>
          <Avatar name={draft || null} size={96} filled={!!email} />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(350)} style={styles.form}>
          <T variant="display" style={styles.center}>
            {editing ? 'Change your name' : 'What should we call you?'}
          </T>
          <T variant="body" tone="dim" style={styles.center}>
            {email ? `Signed in as ${email}.` : 'This is how you show up in the app. You can change it any time.'}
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

          {!editing && available && !email && (
            <>
              <View style={styles.or} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <View style={styles.rule} />
                <T variant="caption" tone="muted">
                  or
                </T>
                <View style={styles.rule} />
              </View>
              <Button
                size="lg"
                fill
                variant="secondary"
                label="Sign in with email"
                onPress={() => {
                  // Keep what they typed: a new account starts with this name.
                  if (isName(draft)) setName(draft);
                  router.push('/sign-in');
                }}
              />
            </>
          )}
        </Animated.View>
      </Screen>
    </KeyboardAvoidingView>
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
  or: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rule: { flex: 1, height: 1, backgroundColor: color.line },
});
