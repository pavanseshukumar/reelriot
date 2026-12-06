import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';

import { partyGame } from '@/party/games';
import {
  allReported,
  createRoom,
  DEFAULT_SETTINGS,
  makeCode,
  makeSeeds,
  reducer,
  RESULTS_MS,
  roundEndsAt,
  roundStartsAt,
  type Action,
  type Room,
  type Settings,
} from '@/party/room';

/** This phone's player id while there's no online backend. */
export const ME = 'me';

/** Demo players for practice rooms, so the lobby, rounds and standings can be tried alone. */
const DEMO_PLAYERS = ['Anu', 'Bala', 'Chitti'];
const DEMO_HOST = { id: 'demo-host', name: 'Ravi' };
const DEMO_HIT_RATE = 0.6;
/** Once everyone has finished, a beat before the results. */
const ALL_DONE_MS = 900;

type State = { room: Room | null };
type Msg = { type: 'set'; room: Room | null } | { type: 'act'; action: Action };

function partyReducer(state: State, msg: Msg): State {
  if (msg.type === 'set') return { room: msg.room };
  return state.room ? { room: reducer(state.room, msg.action) } : state;
}

type Party = {
  room: Room | null;
  me: string;
  isHost: boolean;
  /** True while the room only exists on this phone, with demo players. */
  practice: boolean;
  host: (name: string, settings: Settings) => void;
  join: (code: string, name: string) => void;
  /** This phone finished the round. */
  report: (points: number, answer: string | null) => void;
  setTeam: (teamId: string) => void;
  /** Host moves. */
  updateSettings: (settings: Partial<Settings>) => void;
  start: () => void;
  playAgain: () => void;
  leave: () => void;
};

const PartyContext = createContext<Party | null>(null);

export function useParty(): Party {
  const party = useContext(PartyContext);
  if (!party) throw new Error('useParty must be used inside PartyProvider');
  return party;
}

/**
 * Holds the party room. For now every room is a practice room on this phone: demo players join
 * and play, and this phone also runs the host's clock (results when everyone is done or time is
 * up, then the next round). Online play will swap the transport, not these rules.
 */
export function PartyProvider({ children }: { children: ReactNode }) {
  const [{ room }, send] = useReducer(partyReducer, { room: null });
  const act = useCallback((action: Action) => send({ type: 'act', action }), []);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  const clearAll = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  useEffect(() => clearAll, [clearAll]);

  const host = useCallback(
    (name: string, settings: Settings) => {
      clearAll();
      send({ type: 'set', room: createRoom(makeCode(Math.random), { id: ME, name }, settings) });
      DEMO_PLAYERS.forEach((n, i) => later(1200 + i * 1600, () => act({ type: 'join', id: `demo-${i}`, name: n })));
    },
    [act, clearAll, later],
  );

  const join = useCallback(
    (code: string, name: string) => {
      clearAll();
      // Practice: a demo host's room, with one demo friend already in. The host starts soon after you arrive.
      let r = createRoom(code, DEMO_HOST, DEFAULT_SETTINGS);
      r = reducer(r, { type: 'join', id: 'demo-0', name: DEMO_PLAYERS[0] });
      r = reducer(r, { type: 'join', id: ME, name });
      send({ type: 'set', room: r });
      later(6000, () => act({ type: 'start', seeds: makeSeeds(r.settings.rounds, Math.random), now: Date.now() }));
    },
    [act, clearAll, later],
  );

  /* ---------- the host's clock (this phone runs it in practice) ---------- */

  const phase = room?.phase;
  const phaseAt = room?.phaseAt;
  const everyoneIn = room ? allReported(room) : false;
  const endsAt = room?.phase === 'playing' ? roundEndsAt(room) : 0;

  useEffect(() => {
    if (!phase) return;
    // The phase change is stamped when it happens, not when the timer is set.
    const wait = (ms: number, type: 'results' | 'next') => {
      const t = setTimeout(() => act({ type, now: Date.now() }), Math.max(0, ms));
      return () => clearTimeout(t);
    };
    if (phase === 'playing') return wait(everyoneIn ? ALL_DONE_MS : endsAt - Date.now(), 'results');
    if (phase === 'results') return wait(RESULTS_MS, 'next');
  }, [phase, phaseAt, everyoneIn, endsAt, act]);

  /* ---------- demo players play ---------- */

  const index = room?.index;
  useEffect(() => {
    if (!room || phase !== 'playing') return;
    const game = partyGame(room.settings.game);
    if (!game) return;
    const startAt = roundStartsAt(room);
    const longest = Math.min(game.roundMs(room.settings.seconds) * 0.85, 40_000);
    const ts = room.players
      .filter((p) => p.id !== ME && p.connected)
      .map((p) => {
        const hit = Math.random() < DEMO_HIT_RATE;
        const points = hit ? 10 * (4 + Math.floor(Math.random() * 7)) : 0;
        const at = startAt + 3000 + Math.random() * Math.max(1000, longest - 3000);
        return setTimeout(
          () => act({ type: 'report', id: p.id, round: room.index, points, answer: null }),
          Math.max(0, at - Date.now()),
        );
      });
    return () => ts.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per round
  }, [phase, index, act]);

  const value = useMemo<Party>(
    () => ({
      room,
      me: ME,
      isHost: room?.hostId === ME,
      practice: true,
      host,
      join,
      report: (points, answer) => {
        if (!room) return;
        act({ type: 'report', id: ME, round: room.index, points, answer });
      },
      setTeam: (teamId) => act({ type: 'setTeam', id: ME, teamId }),
      updateSettings: (settings) => act({ type: 'settings', settings }),
      start: () => {
        if (!room) return;
        act({ type: 'start', seeds: makeSeeds(room.settings.rounds, Math.random), now: Date.now() });
      },
      playAgain: () => act({ type: 'again' }),
      leave: () => {
        clearAll();
        send({ type: 'set', room: null });
      },
    }),
    [room, host, join, act, clearAll],
  );

  return <PartyContext value={value}>{children}</PartyContext>;
}
