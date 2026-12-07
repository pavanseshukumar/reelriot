import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { Avatar } from '@/components/profile/avatar';
import { CodeInput } from '@/components/profile/code-input';
import { useProfile } from '@/components/profile/profile-provider';
import { useParty } from '@/components/party/party-provider';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { cleanRoomCode, CODE_LENGTH, isRoomCode } from '@/party/room';
import { color, radius, space } from '@/theme/tokens';

/** Type the host's room code. An invite link (reelriot://party/join?code=KX7P) fills it in. */
export default function JoinParty() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { name } = useProfile();
  const { join } = useParty();
  const [code, setCode] = useState(() => cleanRoomCode(params.code ?? ''));

  const go = (value = code) => {
    if (!isRoomCode(value)) return;
    join(value, name ?? 'Player');
    router.replace('/party/room');
  };

  return (
    <KeyboardAvoider style={styles.flex}>
      <Screen back kicker="Party mode" title="Join a party">
        <T variant="body" tone="dim">
          Type the 4-letter code from your host.
        </T>
        <CodeInput
          value={code}
          onChange={setCode}
          onFilled={go}
          length={CODE_LENGTH}
          clean={cleanRoomCode}
          label={`Room code, ${CODE_LENGTH} characters`}
          autoFocus={!params.code}
        />
        <Button size="hero" fill label="Join room" disabled={!isRoomCode(code)} onPress={() => go()} />

        <View style={styles.me}>
          <Avatar name={name} size={40} />
          <View style={styles.grow}>
            <T variant="caption" tone="muted">
              Joining as
            </T>
            <T variant="bodyStrong" numberOfLines={1}>
              {name ?? 'Player'}
            </T>
          </View>
          <Button variant="ghost" label="Change" onPress={() => router.push('/welcome?edit=1')} />
        </View>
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
});
