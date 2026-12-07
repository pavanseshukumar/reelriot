import { Redirect, router, usePreventRemove, type Href } from 'expo-router';
import { LogOut, Pause, WifiOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Lobby } from '@/components/party/lobby';
import { useParty } from '@/components/party/party-provider';
import { PartyRound } from '@/components/party/round';
import { FinalView, StandingsView } from '@/components/party/standings';
import { Button, IconButton } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { color, space } from '@/theme/tokens';

/** Typed routes list the hub as /party/index; /party is its URL. */
const PARTY_HUB = '/party' as Href;

/** The live room: lobby, rounds, standings and final results, whichever phase the room is in. */
export default function PartyRoom() {
  const party = useParty();
  const { room, me, isHost, practice } = party;
  const confirm = useConfirm();
  /** Set once this phone chooses to leave, so the emptied room doesn't also redirect. */
  const [leaving, setLeaving] = useState(false);

  /** Asks first when leaving would cut a game short, or end the room for everyone. */
  const sure = async () => {
    const inGame = room && room.phase !== 'lobby' && room.phase !== 'final';
    if (!room || (!inGame && !isHost)) return true;
    return confirm({
      title: 'Leave the room?',
      message: isHost
        ? "You're the host, so the party ends for everyone."
        : 'You can rejoin with the code while the room is open.',
      stayLabel: 'Stay',
      leaveLabel: 'Leave',
    });
  };

  // Android back button: ask the same question first.
  const connecting = party.status === 'connecting';
  const allowLeaving = usePreventRemove((!!room || connecting) && !leaving, ({ repeat }) => {
    sure().then((ok) => {
      if (!ok) return;
      setLeaving(true);
      party.leave();
      repeat();
    });
  });

  const leave = async () => {
    if (!(await sure())) return;
    setLeaving(true);
    party.leave();
    allowLeaving();
    // Straight back to the party hub, whatever is in between (or put it there after a deep link).
    router.dismissTo(PARTY_HUB);
  };

  if (connecting) {
    return (
      <Screen back={false} kicker="Party mode" title="Connecting">
        <View style={styles.center}>
          <ActivityIndicator size="large" color={color.accent} />
          <T variant="body" tone="dim" style={styles.text}>
            {party.code && !isHost ? `Joining room ${party.code}…` : 'Opening your room…'}
          </T>
          <Button variant="secondary" label="Cancel" onPress={leave} />
        </View>
      </Screen>
    );
  }

  if (party.status === 'error') {
    const back = () => {
      setLeaving(true);
      party.leave();
      allowLeaving();
      router.dismissTo(PARTY_HUB);
    };
    return (
      <Screen back={false} kicker="Party mode" title="No party">
        <View style={styles.center}>
          <WifiOff size={36} color={color.textDim} />
          <T variant="body" tone="dim" style={styles.text}>
            {party.error}
          </T>
          <Button label="Back to party" onPress={back} />
        </View>
      </Screen>
    );
  }

  if (!room) {
    if (leaving) return null;
    // No room (e.g. the app was reopened on this screen): back to the hub without stacking another one.
    return router.canDismiss() ? <DismissToHub /> : <Redirect href={PARTY_HUB} />;
  }

  // A round draws its own screens: the countdown, the game itself, then the wait for the others.
  if (room.phase === 'playing') {
    return (
      <PartyRound
        key={room.index}
        room={room}
        me={me}
        onReport={party.report}
        onLeave={leave}
        onPause={party.pause}
        onResume={party.resume}
      />
    );
  }

  const round = `Round ${room.index + 1} of ${room.seeds.length}`;
  const title =
    room.phase === 'lobby' ? (isHost ? 'Your room' : 'Lobby') : room.phase === 'results' ? 'Standings' : undefined;
  const kicker = room.phase === 'lobby' ? 'Party mode' : room.phase === 'results' ? round : undefined;

  return (
    <Screen
      title={title}
      kicker={kicker}
      right={
        <View style={styles.actions}>
          {room.phase === 'results' && (
            <IconButton label="Pause the game for everyone" onPress={party.pause} disabled={room.pausedAt != null}>
              <Pause size={20} color={color.text} />
            </IconButton>
          )}
          <IconButton label="Leave the room" onPress={leave}>
            <LogOut size={20} color={color.textDim} />
          </IconButton>
        </View>
      }>
      {room.phase === 'lobby' && (
        <Lobby
          room={room}
          me={me}
          isHost={isHost}
          practice={practice}
          onStart={party.start}
          onTeam={party.setTeam}
          onKick={party.kick}
          onShuffle={party.shuffleTeams}
        />
      )}
      {room.phase === 'results' && <StandingsView room={room} me={me} onResume={party.resume} />}
      {room.phase === 'final' && (
        <FinalView
          room={room}
          me={me}
          isHost={isHost}
          onAgain={party.playAgain}
          onChangeGame={() => {
            party.playAgain();
            router.push('/party/settings' as Href);
          }}
          onLeave={leave}
        />
      )}
    </Screen>
  );
}

/** Pops back to the hub below this screen. */
function DismissToHub() {
  useEffect(() => {
    router.dismissTo(PARTY_HUB);
  }, []);
  return null;
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.xs },
  center: { alignItems: 'center', gap: space.lg, paddingVertical: space.xxxl },
  text: { textAlign: 'center' },
});
