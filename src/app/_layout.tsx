import { Anton_400Regular } from '@expo-google-fonts/anton';
import { Manrope_400Regular, Manrope_600SemiBold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { NAME_KEY, ProfileProvider } from '@/components/profile/profile-provider';
import { AnimatedSplash } from '@/components/brand/animated-splash';
import { InviteRedirect } from '@/components/invite/invite-redirect';
import { INTRO_KEY, IntroContext } from '@/components/brand/intro-state';
import { SplashContext, type Measure } from '@/components/brand/splash-state';
import { ConfirmProvider } from '@/components/ui/confirm';
import { ToastProvider } from '@/components/ui/toast';
import { loadValue, saveValue } from '@/lib/persist';
import { color } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

/** Deep links (e.g. a party invite) open on top of home, so back never leaves the app by surprise. */
export const unstable_settings = { anchor: 'index' };

const navTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: color.bg, card: color.bg, primary: color.accent, text: color.text },
};

/** On the web there is only the invite page, which hands over to the app. */
export default function RootLayout() {
  return Platform.OS === 'web' ? <InviteRedirect /> : <AppLayout />;
}

function AppLayout() {
  const [loaded, error] = useFonts({ Anton_400Regular, Manrope_400Regular, Manrope_600SemiBold, Manrope_800ExtraBold });

  const [introSeen, setIntroSeen] = useState<boolean | null>(null);
  const [savedName, setSavedName] = useState<string | null | undefined>(undefined);
  const [splashDone, setSplashDone] = useState(false);
  const ready = (loaded || !!error) && introSeen !== null && savedName !== undefined;

  useEffect(() => {
    loadValue(INTRO_KEY, false).then(setIntroSeen);
    loadValue<string | null>(NAME_KEY, null).then(setSavedName);
  }, []);

  // The animated splash is drawn on the same background, so hiding the native one is seamless.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  const endSplash = useCallback(() => setSplashDone(true), []);

  // The splash title flies to wherever the home screen's title is; home content rises with `reveal`.
  const reveal = useSharedValue(0);
  const measureTitle = useRef<Measure | null>(null);
  const splash = useMemo(
    () => ({ reveal, registerTitle: (m: Measure | null) => (measureTitle.current = m) }),
    [reveal],
  );
  // First launch goes to the intro (and a player with no name to the welcome screen), so there is no
  // home title to land on.
  const findTarget = useCallback<Measure>(
    (done) => (introSeen && savedName && measureTitle.current ? measureTitle.current(done) : done(null)),
    [introSeen, savedName],
  );
  const intro = useMemo(
    () => ({
      seen: !!introSeen,
      markSeen: () => {
        setIntroSeen(true);
        saveValue(INTRO_KEY, true);
      },
    }),
    [introSeen],
  );

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.bg }}>
      <SafeAreaProvider>
        <ThemeProvider value={navTheme}>
          <ToastProvider>
            <ConfirmProvider>
              <StatusBar style="light" />
                <ProfileProvider initialName={savedName ?? null}>
                  <IntroContext value={intro}>
                    <SplashContext value={splash}>
                      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
                        <Stack.Screen name="intro" options={{ animation: 'fade', gestureEnabled: false }} />
                        <Stack.Screen name="welcome" options={{ animation: 'fade', gestureEnabled: false }} />
                      </Stack>
                    </SplashContext>
                  </IntroContext>
                </ProfileProvider>
              {!splashDone && <AnimatedSplash reveal={reveal} findTarget={findTarget} onDone={endSplash} />}
            </ConfirmProvider>
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
