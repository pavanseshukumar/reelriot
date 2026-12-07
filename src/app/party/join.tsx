import { router, useLocalSearchParams } from 'expo-router';
import { Smartphone } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, TextInput, View } from 'react-native';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { Avatar } from '@/components/profile/avatar';
import { CodeInput } from '@/components/profile/code-input';
import { useProfile } from '@/components/profile/profile-provider';
import { useParty } from '@/components/party/party-provider';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { appInviteLink } from '@/lib/invite';
import { loadValue, saveValue } from '@/lib/persist';
import { cleanName, NAME_MAX } from '@/lib/profile';
import { cleanRoomCode, CODE_LENGTH, isRoomCode } from '@/party/room';
import { color, font, radius, space } from '@/theme/tokens';

/** The name last used in a party, if it differed from the profile name. */
const ALIAS_KEY = 'party-alias';

/**
 * Type the host's room code, and the name to play under (the profile name unless changed).
 * An invite link (https://…/party/join?code=KX7P, or reelriot://party/join?code=KX7P) fills the code in.
 */
export default function JoinParty() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { name } = useProfile();
  const { join } = useParty();
  const [code, setCode] = useState(() => cleanRoomCode(params.code ?? ''));
  const [alias, setAlias] = useState(name ?? '');

  useEffect(() => {
    loadValue<string | null>(ALIAS_KEY, null).then((saved) => {
      if (saved) setAlias((a) => (a === (name ?? '') ? saved : a));
    });
  }, [name]);

  const playAs = cleanName(alias) || name || 'Player';

  const go = (value = code) => {
    if (!isRoomCode(value)) return;
    // Remember a party alias for next time; forget it when it's just the profile name again.
    saveValue(ALIAS_KEY, playAs === name ? null : playAs);
    join(value, playAs);
    router.replace('/party/room');
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen back kicker="Party mode" title="Join a party">
        {Platform.OS === 'web' && isRoomCode(code) && (
          <View style={styles.app}>
            <Smartphone size={20} color={color.accent} />
            <T variant="body" tone="dim" style={styles.grow}>
              Got ReelRiot on this phone? Join from the app.
            </T>
            <Button
              variant="secondary"
              label="Open app"
              onPress={() => Linking.openURL(appInviteLink(code)).catch(() => {})}
            />
          </View>
        )}
        <T variant="body" tone="dim">
          Type the 4-letter code from your host.
        </T>
        <CodeInput
          value={code}
          onChange={setCode}
          onFilled={() => {}}
          length={CODE_LENGTH}
          clean={cleanRoomCode}
          label={`Room code, ${CODE_LENGTH} characters`}
          autoFocus={!params.code}
        />

        <View style={styles.me}>
          <Avatar name={playAs} size={40} />
          <View style={styles.grow}>
            <T variant="caption" tone="muted">
              Play as
            </T>
            <TextInput
              value={alias}
              onChangeText={setAlias}
              onSubmitEditing={() => go()}
              placeholder={name ?? 'Your name'}
              placeholderTextColor={color.textMuted}
              maxLength={NAME_MAX}
              autoCapitalize="words"
              autoComplete="nickname"
              textContentType="nickname"
              returnKeyType="go"
              selectTextOnFocus
              accessibilityLabel="Name to play under in this party"
              style={styles.input}
            />
          </View>
        </View>
        <T variant="caption" tone="muted">
          Only for parties. Your profile name stays {name ?? 'as it is'}.
        </T>

        <Button size="hero" fill label="Join room" disabled={!isRoomCode(code)} onPress={() => go()} />
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.bg },
  grow: { flex: 1 },
  me: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  input: {
    paddingVertical: space.xs,
    color: color.text,
    fontFamily: font.semibold,
    fontSize: 17,
  },
  app: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: `${color.accent}14`,
    borderWidth: 1,
    borderColor: `${color.accent}40`,
  },
});
