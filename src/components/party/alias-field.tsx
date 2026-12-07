import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Avatar } from '@/components/profile/avatar';
import { useProfile } from '@/components/profile/profile-provider';
import { T } from '@/components/ui/text';
import { loadValue, saveValue } from '@/lib/persist';
import { cleanName, NAME_MAX } from '@/lib/profile';
import { color, font, radius, space } from '@/theme/tokens';

/** The name last used in a party, if it differed from the profile name. */
const ALIAS_KEY = 'party-alias';

/**
 * The name to play under in a party: the profile name unless changed, and remembered for next time.
 * `remember()` saves it (call it when the room is opened or joined).
 */
export function usePartyAlias() {
  const { name } = useProfile();
  const [alias, setAlias] = useState(name ?? '');

  useEffect(() => {
    loadValue<string | null>(ALIAS_KEY, null).then((saved) => {
      if (saved) setAlias((a) => (a === (name ?? '') ? saved : a));
    });
  }, [name]);

  const playAs = cleanName(alias) || name || 'Player';
  const remember = () => saveValue(ALIAS_KEY, playAs === name ? null : playAs);
  return { alias, setAlias, playAs, profileName: name, remember };
}

/** "Play as": an editable name with its avatar, and a note that the profile name stays. */
export function AliasField({
  party,
  onSubmit,
}: {
  party: ReturnType<typeof usePartyAlias>;
  onSubmit?: () => void;
}) {
  const { alias, setAlias, playAs, profileName } = party;
  return (
    <View style={styles.wrap}>
      <View style={styles.me}>
        <Avatar name={playAs} size={40} />
        <View style={styles.grow}>
          <T variant="caption" tone="muted">
            Play as
          </T>
          <TextInput
            value={alias}
            onChangeText={setAlias}
            onSubmitEditing={onSubmit}
            placeholder={profileName ?? 'Your name'}
            placeholderTextColor={color.textMuted}
            maxLength={NAME_MAX}
            autoCapitalize="words"
            autoComplete="nickname"
            textContentType="nickname"
            returnKeyType={onSubmit ? 'go' : 'done'}
            selectTextOnFocus
            accessibilityLabel="Name to play under in this party"
            style={styles.input}
          />
        </View>
      </View>
      <T variant="caption" tone="muted">
        Only for parties. Your profile name stays {profileName ?? 'as it is'}.
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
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
  input: { paddingVertical: space.xs, color: color.text, fontFamily: font.semibold, fontSize: 17 },
});
