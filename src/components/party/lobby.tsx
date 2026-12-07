import { router, type Href } from 'expo-router';
import { FlaskConical, Settings2, Share2, Shuffle, UserX } from 'lucide-react-native';
import { useEffect } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Ticket } from '@/components/profile/ticket';
import { Button, IconButton } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { T } from '@/components/ui/text';
import { inviteMessage } from '@/lib/invite';
import { partyGame } from '@/party/games';
import { canStart, MAX_PLAYERS, type Player, type Room } from '@/party/room';
import { color, font, radius, space } from '@/theme/tokens';

import { PlayerDot, Tag } from './bits';
import { gameInfo } from './game-screens';
import { settingsSummary } from './settings-form';

/** The waiting room: the code to share, who's in, teams, and the host's Start button. */
export function Lobby({
  room,
  me,
  isHost,
  practice,
  onStart,
  onTeam,
  onKick,
  onShuffle,
}: {
  room: Room;
  me: string;
  isHost: boolean;
  practice: boolean;
  onStart: () => void;
  onTeam: (teamId: string) => void;
  onKick: (playerId: string) => void;
  onShuffle: () => void;
}) {
  const { settings } = room;
  const confirm = useConfirm();
  /** The host can remove anyone but themselves, after a check. */
  const kick = isHost
    ? (p: Player) =>
        confirm({
          title: `Remove ${p.name}?`,
          message: "They'll leave the lobby and can't rejoin this room.",
          stayLabel: 'Keep them',
          leaveLabel: 'Remove',
        }).then((yes) => yes && onKick(p.id))
    : undefined;
  const ready = canStart(room);
  const hostName = room.players.find((p) => p.id === room.hostId)?.name ?? 'the host';
  const game = partyGame(settings.game);
  const info = game ? gameInfo(game.slug) : null;
  const GameIcon = info?.icon;
  const summary = settingsSummary(settings);

  return (
    <View style={styles.wrap}>
      {practice && (
        <View style={styles.practice}>
          <FlaskConical size={16} color={color.steal} />
          <T variant="caption" style={styles.practiceText}>
            <T variant="caption" style={styles.practiceStrong}>
              Practice room.
            </T>{' '}
            Demo players join so you can try it out. Rooms go online once the app is connected to the party server.
          </T>
        </View>
      )}

      <Ticket
        top={
          <View style={styles.codeBlock}>
            <T variant="label" tone="accent">
              Room code
            </T>
            <View style={styles.codeRow} accessible accessibilityLabel={`Room code ${room.code.split('').join(' ')}`}>
              {room.code.split('').map((ch, i) => (
                <Animated.View key={i} entering={FadeInDown.delay(i * 60).duration(300)} style={styles.codeTile}>
                  <T style={styles.codeChar}>{ch}</T>
                </Animated.View>
              ))}
            </View>
            <T variant="caption" tone="muted" style={styles.center}>
              Share the invite link, or friends open Party mode, tap Join and type this code.
            </T>
          </View>
        }
        bottom={
          <View style={styles.stub}>
            <View style={styles.gameRow}>
              {GameIcon && (
                <View style={styles.gameIcon}>
                  <GameIcon size={20} color={color.accent} />
                </View>
              )}
              <View style={styles.flex}>
                <T variant="title" numberOfLines={1}>
                  {info?.name ?? 'No game picked'}
                </T>
                <T variant="caption" tone="muted">
                  {summary}
                </T>
              </View>
            </View>
            <View style={styles.stubActions}>
              {isHost && (
                <Button
                  style={styles.flex}
                  variant="secondary"
                  icon={<Settings2 size={16} color={color.text} />}
                  label="Change game"
                  onPress={() => router.push('/party/settings' as Href)}
                />
              )}
              <Button
                style={styles.flex}
                variant="secondary"
                icon={<Share2 size={16} color={color.text} />}
                label="Invite"
                onPress={() => Share.share({ message: inviteMessage(room.code) }).catch(() => {})}
              />
            </View>
          </View>
        }
      />

      <View style={styles.sectionHead}>
        <T variant="label" tone="muted">
          Players
        </T>
        <T variant="caption" tone="muted">
          {room.players.length} of {MAX_PLAYERS}
        </T>
      </View>

      {settings.mode === 'teams' ? (
        <View style={styles.teams}>
          {isHost && (
            <Button
              variant="secondary"
              icon={<Shuffle size={16} color={color.text} />}
              label="Randomize teams"
              disabled={room.players.length < 2}
              onPress={onShuffle}
            />
          )}
          {room.teams.map((t) => {
            const members = room.players.filter((p) => p.teamId === t.id);
            const mine = members.some((p) => p.id === me);
            return (
              <Animated.View
                key={t.id}
                layout={LinearTransition.duration(220)}
                style={[styles.team, { borderColor: mine ? `${t.color}AA` : color.line }]}>
                <View style={styles.teamHead}>
                  <View style={[styles.swatch, { backgroundColor: t.color }]} />
                  <T variant="title" style={styles.flex} numberOfLines={1}>
                    {t.name}
                  </T>
                  {mine ? (
                    <Tag label="Your team" tone="accent" />
                  ) : (
                    <Button variant="ghost" label="Join" onPress={() => onTeam(t.id)} />
                  )}
                </View>
                {members.length ? (
                  members.map((p) => (
                    <PlayerRow key={p.id} player={p} tint={t.color} me={me} hostId={room.hostId} onKick={kick} />
                  ))
                ) : (
                  <T variant="caption" tone="muted">
                    No one yet
                  </T>
                )}
              </Animated.View>
            );
          })}
        </View>
      ) : (
        <View style={styles.list}>
          {room.players.map((p) => (
            <PlayerRow key={p.id} player={p} tint={p.color} me={me} hostId={room.hostId} onKick={kick} />
          ))}
          {room.players.length < 2 && <Waiting text="Waiting for friends to join" />}
        </View>
      )}

      <View style={styles.footer}>
        {isHost ? (
          <>
            <Button size="hero" fill label="Start the party" disabled={!ready.ok} onPress={onStart} />
            {!ready.ok && ready.reason && (
              <T variant="caption" tone="muted" style={styles.center}>
                {ready.reason}
              </T>
            )}
          </>
        ) : (
          <Waiting text={`Waiting for ${hostName} to start`} />
        )}
      </View>
    </View>
  );
}

function PlayerRow({
  player,
  tint,
  me,
  hostId,
  onKick,
}: {
  player: Player;
  tint: string;
  me: string;
  hostId: string;
  onKick?: (p: Player) => void;
}) {
  const canKick = onKick && player.id !== hostId;
  return (
    <Animated.View entering={FadeIn.duration(300)} layout={LinearTransition.duration(220)} style={styles.player}>
      <PlayerDot name={player.name} tint={tint} away={!player.connected} />
      <T variant="bodyStrong" style={styles.flex} numberOfLines={1}>
        {player.name}
      </T>
      {player.id === hostId && <Tag label="Host" />}
      {player.id === me && <Tag label="You" tone="accent" />}
      {canKick && (
        <IconButton label={`Remove ${player.name}`} onPress={() => onKick(player)}>
          <UserX size={18} color={color.textDim} />
        </IconButton>
      )}
    </Animated.View>
  );
}

/** Three dots that pulse in turn. */
function Dot({ delay }: { delay: number }) {
  const o = useSharedValue(0.25);
  useEffect(() => {
    o.set(
      withDelay(
        delay,
        withRepeat(withSequence(withTiming(1, { duration: 400 }), withTiming(0.25, { duration: 400 })), -1),
      ),
    );
  }, [o, delay]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={[styles.pulse, style]} />;
}

function Waiting({ text }: { text: string }) {
  return (
    <View style={styles.waiting} accessibilityLiveRegion="polite">
      <T variant="body" tone="muted">
        {text}
      </T>
      <View style={styles.dots}>
        <Dot delay={0} />
        <Dot delay={160} />
        <Dot delay={320} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.lg },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  practice: {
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
  practiceText: { flex: 1, color: color.textDim },
  practiceStrong: { fontFamily: font.bold, color: color.steal },
  codeBlock: { alignItems: 'center', gap: space.md },
  codeRow: { flexDirection: 'row', gap: space.sm },
  codeTile: {
    width: 62,
    height: 76,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.bg,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  codeChar: { fontFamily: font.display, fontSize: 44, lineHeight: 56, color: color.text },
  stub: { gap: space.md },
  stubActions: { flexDirection: 'row', gap: space.sm },
  gameRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  gameIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${color.accent}1F`,
  },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.sm },
  list: { gap: space.sm },
  teams: { gap: space.md },
  team: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, backgroundColor: color.surface },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  swatch: { width: 14, height: 14, borderRadius: 4, transform: [{ rotate: '12deg' }] },
  player: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  footer: { gap: space.sm, paddingTop: space.md },
  waiting: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: space.md,
  },
  dots: { flexDirection: 'row', gap: 5 },
  pulse: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.textMuted },
});
