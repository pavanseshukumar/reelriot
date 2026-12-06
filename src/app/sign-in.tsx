import { router } from 'expo-router';
import {
  CalendarDays,
  ChevronRight,
  FlaskConical,
  LogOut,
  Mail,
  MailCheck,
  PencilLine,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { useAuth } from '@/components/auth/auth-provider';
import { Avatar } from '@/components/auth/avatar';
import { CodeInput } from '@/components/auth/code-input';
import { useProfile } from '@/components/auth/profile-provider';
import { Ticket } from '@/components/auth/ticket';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { useToast } from '@/components/ui/toast';
import { DEMO_CODE, isCode, isEmail, maskEmail, normalizeEmail, RESEND_SECONDS } from '@/lib/auth';
import { color, font, radius, space } from '@/theme/tokens';

const editName = () => router.push('/welcome?edit=1');

/**
 * The account page, opened from the home avatar: who is playing up top, and a ticket below it.
 * Guests get the email one-time-code sign-in on the ticket (optional; games never need it);
 * signed-in players get their account details and sign-out.
 */
export default function Account() {
  const { available, user } = useAuth();

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen back title="Account">
        <Hero signedIn={!!user} />
        <Animated.View entering={FadeInDown.delay(120).duration(380)} style={styles.body}>
          {user ? <AccountTicket /> : available ? <SignInTicket /> : <UnavailableTicket />}
          {!user && (
            <T variant="caption" tone="muted" style={styles.centerText}>
              Every game works without an account.
            </T>
          )}
        </Animated.View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Hero({ signedIn }: { signedIn: boolean }) {
  const { name } = useProfile();
  return (
    <View style={styles.hero}>
      <Animated.View entering={FadeIn.duration(300)}>
        <Avatar name={name} size={104} filled={signedIn} />
      </Animated.View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name ?? 'Player'}. Change name`}
        hitSlop={8}
        onPress={editName}
        style={({ pressed }) => [styles.nameRow, pressed && styles.pressed]}>
        <T variant="display" numberOfLines={1} style={styles.name}>
          {name ?? 'Player'}
        </T>
        <View style={styles.pencil}>
          <PencilLine size={14} color={color.textDim} />
        </View>
      </Pressable>

      {signedIn ? (
        <View style={[styles.chip, styles.chipOn]}>
          <View style={styles.dot} />
          <T variant="label" tone="accent">
            Signed in
          </T>
        </View>
      ) : (
        <View style={styles.chip}>
          <UserRound size={12} color={color.textMuted} />
          <T variant="label" tone="muted">
            Guest · this phone
          </T>
        </View>
      )}
    </View>
  );
}

function TicketHead(props: { kicker: string; title: string; body: ReactNode; Icon: LucideIcon; tilt: string }) {
  const { kicker, title, body, Icon, tilt } = props;
  return (
    <>
      <View style={styles.head}>
        <View style={styles.headText}>
          <T variant="label" tone="accent">
            {kicker}
          </T>
          <T variant="title">{title}</T>
        </View>
        <View style={[styles.badge, { transform: [{ rotate: tilt }] }]}>
          <Icon size={22} color={color.accent} strokeWidth={2} />
        </View>
      </View>
      <T variant="body" tone="dim">
        {body}
      </T>
    </>
  );
}

function InfoRow(props: { Icon: LucideIcon; label: string; value: string; onPress?: () => void }) {
  const { Icon, label, value, onPress } = props;
  const inner = (
    <>
      <View style={styles.rowIcon}>
        <Icon size={18} color={color.textDim} />
      </View>
      <View style={styles.rowText}>
        <T variant="caption" tone="muted">
          {label}
        </T>
        <T variant="bodyStrong" numberOfLines={1}>
          {value}
        </T>
      </View>
      {onPress && <ChevronRight size={18} color={color.textMuted} />}
    </>
  );
  if (!onPress) return <View style={styles.row}>{inner}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}. Change`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {inner}
    </Pressable>
  );
}

function joinedOn(iso: string | undefined): string | null {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return at.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function AccountTicket() {
  const { email, user, signOut } = useAuth();
  const { name } = useProfile();
  const confirm = useConfirm();
  const toast = useToast();
  const joined = joinedOn(user?.createdAt ?? undefined);

  const leave = async () => {
    const ok = await confirm({
      title: 'Sign out?',
      message: 'Your name stays on this phone. Sign in again any time.',
      stayLabel: 'Cancel',
      leaveLabel: 'Sign out',
    });
    if (!ok) return;
    await signOut();
    toast('Signed out');
  };

  return (
    <Ticket
      top={
        <View style={styles.rows}>
          <InfoRow Icon={PencilLine} label="Name" value={name ?? 'Player'} onPress={editName} />
          <View style={styles.rule} />
          <InfoRow Icon={Mail} label="Email" value={email ?? ''} />
          {joined && (
            <>
              <View style={styles.rule} />
              <InfoRow Icon={CalendarDays} label="Joined" value={joined} />
            </>
          )}
        </View>
      }
      bottom={
        <Button
          size="lg"
          fill
          variant="danger"
          icon={<LogOut size={18} color="#FCA5A5" />}
          label="Sign out"
          onPress={leave}
        />
      }
    />
  );
}

function UnavailableTicket() {
  return (
    <Ticket
      top={
        <TicketHead
          kicker="Coming soon"
          title="Sign in with email"
          Icon={Mail}
          tilt="-8deg"
          body="Sign-in isn't set up in this build yet. When it is, your name will follow you to any phone."
        />
      }
    />
  );
}

type Step = 'email' | 'code';

/** Seconds left before another code can be sent. */
function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, () => setLeft(RESEND_SECONDS)] as const;
}

/** Shown while sign-in is pretend, so nobody waits for an email that will never come. */
function DemoNote({ withCode }: { withCode: boolean }) {
  return (
    <View style={styles.demo}>
      <FlaskConical size={16} color={color.steal} />
      <T variant="caption" style={styles.demoText}>
        <T variant="caption" style={styles.demoStrong}>
          Demo mode.
        </T>{' '}
        {withCode ? `No email is sent: the code is ${DEMO_CODE}.` : 'Any email works, and no email is sent.'}
      </T>
    </View>
  );
}

function SignInTicket() {
  const { demo, sendCode: requestCode, verifyCode } = useAuth();
  const toast = useToast();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, startResendTimer] = useCountdown();
  const codeInput = useRef<ComponentRef<typeof TextInput>>(null);

  const sendCode = async () => {
    if (busy) return;
    const address = normalizeEmail(email);
    if (!isEmail(address)) {
      setError('Enter a full email address, like name@example.com.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await requestCode(address);
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    setEmail(address);
    setCode('');
    setStep('code');
    startResendTimer();
    setTimeout(() => codeInput.current?.focus(), 250);
  };

  const verify = async (value = code) => {
    if (busy || !isCode(value)) return;
    setBusy(true);
    setError(null);
    const { error: err } = await verifyCode(email, value);
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    toast(`Signed in as ${email}`, 'right');
    router.back();
  };

  if (step === 'email') {
    return (
      <Animated.View key="email" entering={FadeIn.duration(250)}>
        <Ticket
          top={
            <TicketHead
              kicker="Save your spot"
              title="Sign in with email"
              Icon={Mail}
              tilt="-8deg"
              body="We'll email you a one-time code. No password, and your name comes with you to any phone."
            />
          }
          bottom={
            <>
              {demo && <DemoNote withCode={false} />}
              <TextInput
                value={email}
                onChangeText={(t) => {
                  setEmail(t);
                  setError(null);
                }}
                onSubmitEditing={sendCode}
                placeholder="you@example.com"
                placeholderTextColor={color.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                keyboardType="email-address"
                returnKeyType="send"
                editable={!busy}
                accessibilityLabel="Email address"
                style={[styles.input, !!error && styles.inputError]}
              />
              {!!error && <ErrorText message={error} />}
              <Button
                size="lg"
                fill
                label={busy ? 'Sending…' : 'Send code'}
                disabled={busy || !email}
                onPress={sendCode}
              />
            </>
          }
        />
      </Animated.View>
    );
  }

  return (
    <Animated.View key="code" entering={FadeInDown.duration(300)}>
      <Ticket
        top={
          <TicketHead
            kicker="Check your inbox"
            title="Enter the code"
            Icon={MailCheck}
            tilt="6deg"
            body={
              <>
                {demo ? 'Signing in as ' : 'We sent a code to '}
                <T variant="bodyStrong">{maskEmail(email)}</T>
                {demo ? '.' : '. It can take a minute, so check spam too.'}
              </>
            }
          />
        }
        bottom={
          <>
            {demo && <DemoNote withCode />}
            <CodeInput
              inputRef={codeInput}
              value={code}
              onChange={(next) => {
                setCode(next);
                setError(null);
              }}
              onFilled={(full) => verify(full)}
              error={!!error}
            />
            {!!error && <ErrorText message={error} />}
            <Button
              size="lg"
              fill
              label={busy ? 'Checking…' : 'Sign in'}
              disabled={busy || !isCode(code)}
              onPress={() => verify()}
            />
            <View style={styles.links}>
              <Button
                variant="ghost"
                label="Another email"
                onPress={() => {
                  setStep('email');
                  setError(null);
                }}
              />
              <Button
                variant="ghost"
                label={resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                disabled={busy || resendIn > 0}
                onPress={sendCode}
              />
            </View>
          </>
        }
      />
    </Animated.View>
  );
}

function ErrorText({ message }: { message: string }) {
  return (
    <T variant="caption" style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
      {message}
    </T>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.bg },
  body: { gap: space.lg, paddingBottom: space.xl },
  centerText: { textAlign: 'center' },
  pressed: { opacity: 0.75 },

  hero: { alignItems: 'center', gap: space.md, paddingTop: space.md, paddingBottom: space.xxl },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: '100%' },
  name: { flexShrink: 1 },
  pencil: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: color.line,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 28,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  chipOn: { borderColor: `${color.accent}55`, backgroundColor: `${color.accent}14` },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.accent },

  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  headText: { flex: 1, gap: space.xs },
  badge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${color.accent}1F`,
    borderWidth: 1,
    borderColor: `${color.accent}44`,
  },

  rows: { marginVertical: -space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceRaised,
  },
  rowText: { flex: 1, gap: 2 },
  rule: { height: 1, backgroundColor: color.line, marginLeft: 48 },

  input: {
    height: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.bg,
    paddingHorizontal: space.lg,
    color: color.text,
    fontFamily: font.semibold,
    fontSize: 17,
  },
  inputError: { borderColor: color.wrong },
  error: { color: '#FCA5A5', marginTop: -space.xs },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.sm,
    backgroundColor: `${color.steal}14`,
    borderWidth: 1,
    borderColor: `${color.steal}40`,
  },
  demoText: { flex: 1, color: color.textDim },
  demoStrong: { fontFamily: font.bold, color: color.steal },
});
