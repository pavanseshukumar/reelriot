import { Redirect, router, usePreventRemove, type Href } from 'expo-router';
import { LogOut } from 'lucide-react-native';
import { useState } from 'react';

import { Lobby } from '@/components/party/lobby';
import { useParty } from '@/components/party/party-provider';
import { PartyRound } from '@/components/party/round';
import { FinalView, StandingsView } from '@/components/party/standings';
import { IconButton } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Screen } from '@/components/ui/screen';
import { color } from '@/theme/tokens';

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
  const allowLeaving = usePreventRemove(!!room && !leaving, ({ repeat }) => {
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
    if (router.canGoBack()) router.back();
    else router.replace(PARTY_HUB);
  };

  if (!room) return leaving ? null : <Redirect href={PARTY_HUB} />;

  // A round draws its own screens: the countdown, the game itself, then the wait for the others.
  if (room.phase === 'playing') {
    return <PartyRound key={room.index} room={room} me={me} onReport={party.report} onLeave={leave} />;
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
        <IconButton label="Leave the room" onPress={leave}>
          <LogOut size={20} color={color.textDim} />
        </IconButton>
      }>
      {room.phase === 'lobby' && (
        <Lobby room={room} me={me} isHost={isHost} practice={practice} onStart={party.start} onTeam={party.setTeam} />
      )}
      {room.phase === 'results' && <StandingsView room={room} me={me} />}
      {room.phase === 'final' && (
        <FinalView room={room} me={me} isHost={isHost} onAgain={party.playAgain} onLeave={leave} />
      )}
    </Screen>
  );
}
