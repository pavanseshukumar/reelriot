import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { KeyboardAvoider } from '@/components/ui/keyboard-avoider';
import { CodeInput } from '@/components/profile/code-input';
import { AliasField, usePartyAlias } from '@/components/party/alias-field';
import { useParty } from '@/components/party/party-provider';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { cleanRoomCode, CODE_LENGTH, isRoomCode } from '@/party/room';
import { color } from '@/theme/tokens';

/**
 * Type the host's room code, and the name to play under (the profile name unless changed).
 * An invite link (https://…/party/join?code=KX7P, or reelriot://party/join?code=KX7P) fills the code in.
 */
export default function JoinParty() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { join } = useParty();
  const alias = usePartyAlias();
  const [code, setCode] = useState(() => cleanRoomCode(params.code ?? ''));

  const go = () => {
    if (!isRoomCode(code)) return;
    alias.remember();
    join(code, alias.playAs);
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
          onFilled={() => {}}
          length={CODE_LENGTH}
          clean={cleanRoomCode}
          label={`Room code, ${CODE_LENGTH} characters`}
          autoFocus={!params.code}
        />
        <AliasField party={alias} onSubmit={go} />
        <Button size="hero" fill label="Join room" disabled={!isRoomCode(code)} onPress={go} />
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.bg },
});
