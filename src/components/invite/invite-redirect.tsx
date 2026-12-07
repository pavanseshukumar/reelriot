import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { appInviteLink } from '@/lib/invite';
import { cleanRoomCode, isRoomCode } from '@/party/room';
import { color, radius, space } from '@/theme/tokens';

/** The app's own link: an Android intent (opens the app, or its store page), or the reelriot:// scheme elsewhere. */
function openLink(code: string | null) {
  const path = code ? `party/join?code=${code}` : '';
  const pkg = Constants.expoConfig?.android?.package;
  const android = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  if (android && pkg) return `intent://${path}#Intent;scheme=reelriot;package=${pkg};end`;
  return code ? appInviteLink(code) : 'reelriot://';
}

/**
 * The whole web build: invite links (https://…/party/join?code=KX7P) land here and hand over to the
 * app. ReelRiot isn't played in a browser. On Android, verified App Links skip this page entirely.
 */
export function InviteRedirect() {
  // Read on the client only: the static export has no query string.
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('code') ?? '';
    const c = cleanRoomCode(raw);
    const found = isRoomCode(c) ? c : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the query string only exists in the browser, after the static page loads
    setCode(found);
    // Try the app straight away; the button is there if the browser wants a tap first.
    window.location.href = openLink(found);
  }, []);

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.brand}>REELRIOT</Text>
        <Text style={styles.title}>{code ? "You're invited to a party" : 'Open ReelRiot'}</Text>
        {code && (
          <View style={styles.codeRow} accessibilityLabel={`Room code ${code.split('').join(' ')}`}>
            {code.split('').map((ch, i) => (
              <View key={i} style={styles.tile}>
                <Text style={styles.ch}>{ch}</Text>
              </View>
            ))}
          </View>
        )}
        <Pressable
          accessibilityRole="link"
          onPress={() => (window.location.href = openLink(code))}
          style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}>
          <Text style={styles.buttonText}>Open in ReelRiot</Text>
        </Pressable>
        <Text style={styles.note}>
          {code
            ? `Nothing happened? Open ReelRiot, go to Party mode → Join and type ${code}.`
            : 'ReelRiot is played in the app.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: '100%', backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: space.lg,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
  },
  brand: { color: color.accent, fontSize: 14, fontWeight: '800', letterSpacing: 3 },
  title: { color: color.text, fontSize: 26, fontWeight: '800', textAlign: 'center' },
  codeRow: { flexDirection: 'row', gap: space.sm },
  tile: {
    width: 54,
    height: 66,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.bg,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  ch: { color: color.text, fontSize: 36, fontWeight: '800' },
  button: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: space.lg,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
  },
  buttonText: { color: color.accentInk, fontSize: 17, fontWeight: '800' },
  note: { color: color.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
