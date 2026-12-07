import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { loadValue, saveValue } from '@/lib/persist';
import { supabase } from '@/lib/supabase';
import { partyGame } from '@/party/games';
import {
  channelName,
  CODE_CHECK_MS,
  codeTaken,
  createClockSync,
  HEARTBEAT_MS,
  HOST_GONE_MS,
  isGuestAction,
  JOIN_TIMEOUT_MS,
  joinOutcome,
  makePlayerId,
  RESEND_MS,
  toLocalRoom,
  type ActMessage,
  type Presence,
  type StateMessage,
} from '@/party/online';
import {
  allReported,
  createRoom,
  DEFAULT_SETTINGS,
  hasReported,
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

/** This phone's player id in practice rooms. Online it has a random id kept on the phone. */
export const ME = 'me';
const PLAYER_ID_KEY = 'party-player-id';

/** Demo players for practice rooms, so the lobby, rounds and standings can be tried alone. */
const DEMO_PLAYERS = ['Anu', 'Bala', 'Chitti'];
const DEMO_HOST = { id: 'demo-host', name: 'Ravi' };
const DEMO_HIT_RATE = 0.6;
/** Once everyone has finished, a beat before the results. */
const ALL_DONE_MS = 900;
/** Tries at a free room code before giving up. */
const CODE_TRIES = 3;

type State = { room: Room | null };
type Msg = { type: 'set'; room: Room | null } | { type: 'act'; action: Action };

function partyReducer(state: State, msg: Msg): State {
  if (msg.type === 'set') return { room: msg.room };
  return state.room ? { room: reducer(state.room, msg.action) } : state;
}

/** practice: on this phone with demo players. host / guest: an online room. */
type Mode = 'practice' | 'host' | 'guest';
/** connecting: opening or joining an online room. error: it failed or ended; `error` says why. */
export type PartyStatus = 'idle' | 'connecting' | 'live' | 'error';

type Party = {
  room: Room | null;
  me: string;
  isHost: boolean;
  /** True while the room only exists on this phone, with demo players (no server keys). */
  practice: boolean;
  status: PartyStatus;
  error: string | null;
  /** The code being joined, while connecting. */
  code: string | null;
  host: (name: string, settings: Settings) => void;
  join: (code: string, name: string) => void;
  /** This phone finished the round: its points, the answer, whether it cracked it, and how long it took. */
  report: (points: number, answer: string | null, solved: boolean, ms: number) => void;
  /** Anyone can pause; only the host can resume. */
  pause: () => void;
  resume: () => void;
  setTeam: (teamId: string) => void;
  /** Host moves. */
  kick: (playerId: string) => void;
  /** Deals the players into random teams. */
  shuffleTeams: () => void;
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
 * Holds the party room. With Supabase keys a room is online: the host's phone runs the rules and
 * the clock and shares the room over Realtime, and guests send their moves to it (see
 * party/online). Without keys every room is a practice room on this phone with demo players.
 */
export function PartyProvider({ children }: { children: ReactNode }) {
  const [{ room }, send] = useReducer(partyReducer, { room: null });
  const act = useCallback((action: Action) => send({ type: 'act', action }), []);
  const [mode, setMode] = useState<Mode | null>(null);
  const [status, setStatusState] = useState<PartyStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [me, setMe] = useState(ME);
  /** Bumped to make the host resend the room at once (e.g. to answer a join it turned away). */
  const [pulse, setPulse] = useState(0);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const channel = useRef<RealtimeChannel | null>(null);
  /** Each host/join/leave starts a new run; async work from an older run is dropped. */
  const run = useRef(0);
  const myId = useRef<string | null>(null);
  const clock = useRef(createClockSync());
  const lastHeard = useRef(0);
  /** A guest's moves the host hasn't shown yet, resent until it does. */
  const pending = useRef<{ join?: Action; report?: Action }>({});
  const latestRoom = useRef<Room | null>(null);
  useEffect(() => {
    latestRoom.current = room;
  }, [room]);
  /** Read by network callbacks, which can't wait for a render to see a new status. */
  const statusRef = useRef<PartyStatus>('idle');
  const setStatus = useCallback((s: PartyStatus) => {
    statusRef.current = s;
    setStatusState(s);
  }, []);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  const clearAll = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  /* ---------- the channel ---------- */

  const closeChannel = useCallback((last?: { event: string; payload: object }) => {
    const ch = channel.current;
    channel.current = null;
    if (!ch || !supabase) return;
    const client = supabase;
    if (last) {
      // say goodbye first, then hang up either way
      ch.send({ type: 'broadcast', event: last.event, payload: last.payload })
        .catch(() => {})
        .finally(() => client.removeChannel(ch));
    } else client.removeChannel(ch);
  }, []);

  const broadcast = useCallback((event: string, payload: object) => {
    channel.current?.send({ type: 'broadcast', event, payload }).catch(() => {});
  }, []);

  /** Back to no room. Starts a new run, so anything still in flight is ignored. */
  const reset = useCallback(
    (last?: { event: string; payload: object }) => {
      run.current += 1;
      clearAll();
      closeChannel(last);
      pending.current = {};
      clock.current.reset();
      send({ type: 'set', room: null });
      setMode(null);
      setCode(null);
      setError(null);
      setStatus('idle');
    },
    [clearAll, closeChannel, setStatus],
  );
  useEffect(() => () => reset(), [reset]);

  const fail = useCallback(
    (message: string) => {
      run.current += 1;
      clearAll();
      closeChannel();
      pending.current = {};
      send({ type: 'set', room: null });
      setError(message);
      setStatus('error');
    },
    [clearAll, closeChannel, setStatus],
  );

  const playerId = useCallback(async () => {
    if (myId.current) return myId.current;
    let id = await loadValue<string | null>(PLAYER_ID_KEY, null);
    if (!id) {
      id = makePlayerId(Math.random);
      await saveValue(PLAYER_ID_KEY, id);
    }
    myId.current = id;
    return id;
  }, []);

  /** Opens the room's channel. Resolves once subscribed (or failed); presence is tracked by the caller. */
  const subscribe = useCallback(
    (roomCode: string, id: string, setup: (ch: RealtimeChannel) => void, onReady: (ch: RealtimeChannel) => void) =>
      new Promise<boolean>((resolve) => {
        if (!supabase) return resolve(false);
        const ch = supabase.channel(channelName(roomCode), {
          config: { broadcast: { self: false, ack: false }, presence: { key: id } },
        });
        setup(ch);
        channel.current = ch;
        let settled = false;
        ch.subscribe((s) => {
          if (s === 'SUBSCRIBED') {
            // also runs again after a dropped connection comes back
            onReady(ch);
            if (!settled) resolve((settled = true));
          } else if ((s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') && !settled) {
            settled = true;
            resolve(false);
          }
        });
      }),
    [],
  );

  /* ---------- hosting ---------- */

  const host = useCallback(
    (name: string, settings: Settings) => {
      reset();
      const mine = run.current;
      if (!supabase) {
        setMe(ME);
        setMode('practice');
        setStatus('live');
        send({ type: 'set', room: createRoom(makeCode(Math.random), { id: ME, name }, settings) });
        DEMO_PLAYERS.forEach((n, i) => later(1200 + i * 1600, () => act({ type: 'join', id: `demo-${i}`, name: n })));
        return;
      }
      setMode('host');
      setStatus('connecting');

      (async () => {
        const id = await playerId();
        if (run.current !== mine) return;
        setMe(id);
        const presence: Presence = { id, name, host: true };

        for (let attempt = 0; attempt < CODE_TRIES; attempt++) {
          const roomCode = makeCode(Math.random);
          setCode(roomCode);
          let check: (taken: boolean) => void = () => {};
          const checked = new Promise<boolean>((r) => (check = r));
          const ok = await subscribe(
            roomCode,
            id,
            (ch) => {
              ch.on('broadcast', { event: 'act' }, ({ payload }) => {
                const { action, from } = payload as ActMessage;
                if (!isGuestAction(action, from)) return;
                // a pause is stamped with the host's clock, which runs the room
                act(action.type === 'pause' ? { ...action, now: Date.now() } : action);
                // answer a join even when the reducer turned it away, so the guest hears why
                if (action.type === 'join') setPulse((p) => p + 1);
              });
              ch.on('presence', { event: 'join' }, ({ newPresences }) => {
                for (const p of newPresences as unknown as Presence[])
                  if (p.id !== id) act({ type: 'connection', id: p.id, connected: true });
              });
              ch.on('presence', { event: 'leave' }, ({ leftPresences }) => {
                for (const p of leftPresences as unknown as Presence[])
                  if (p.id !== id) act({ type: 'connection', id: p.id, connected: false });
              });
            },
            (ch) => {
              if (statusRef.current === 'live') {
                ch.track(presence).catch(() => {});
                return;
              }
              // listen for another host on this code before claiming it
              setTimeout(() => {
                check(codeTaken(ch.presenceState<Presence>(), id));
              }, CODE_CHECK_MS);
            },
          );
          if (run.current !== mine) return;
          if (!ok) return fail("Couldn't reach the party server. Check your internet and try again.");
          const taken = await checked;
          if (run.current !== mine) return;
          if (taken) {
            closeChannel();
            continue;
          }
          await channel.current?.track(presence).catch(() => {});
          if (run.current !== mine) return;
          send({ type: 'set', room: createRoom(roomCode, { id, name }, settings) });
          setStatus('live');
          return;
        }
        fail("Couldn't find a free room code. Try again.");
      })();
    },
    [act, closeChannel, fail, later, playerId, reset, setStatus, subscribe],
  );

  // The host shares the room on every change, and again on a heartbeat for anyone who missed one.
  useEffect(() => {
    if (mode !== 'host' || status !== 'live' || !room) return;
    broadcast('state', { room, sentAt: Date.now() } satisfies StateMessage);
  }, [mode, status, room, pulse, broadcast]);
  useEffect(() => {
    if (mode !== 'host' || status !== 'live') return;
    const t = setInterval(() => {
      const r = latestRoom.current;
      if (r) broadcast('state', { room: r, sentAt: Date.now() } satisfies StateMessage);
    }, HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [mode, status, broadcast]);

  /* ---------- joining ---------- */

  const join = useCallback(
    (roomCode: string, name: string) => {
      reset();
      const mine = run.current;
      if (!supabase) {
        // Practice: a demo host's room, with one demo friend already in. The host starts soon after you arrive.
        setMe(ME);
        setMode('practice');
        setStatus('live');
        let r = createRoom(roomCode, DEMO_HOST, DEFAULT_SETTINGS);
        r = reducer(r, { type: 'join', id: 'demo-0', name: DEMO_PLAYERS[0] });
        r = reducer(r, { type: 'join', id: ME, name });
        send({ type: 'set', room: r });
        later(6000, () => act({ type: 'start', seeds: makeSeeds(r.settings.rounds, Math.random), now: Date.now() }));
        return;
      }
      setMode('guest');
      setStatus('connecting');
      setCode(roomCode);

      (async () => {
        const id = await playerId();
        if (run.current !== mine) return;
        setMe(id);
        const presence: Presence = { id, name, host: false };
        const joinAction: Action = { type: 'join', id, name };
        const sendAct = (action: Action) => broadcast('act', { action, from: id } satisfies ActMessage);

        const ok = await subscribe(
          roomCode,
          id,
          (ch) => {
            ch.on('broadcast', { event: 'state' }, ({ payload }) => {
              if (run.current !== mine) return;
              const msg = payload as StateMessage;
              const now = Date.now();
              lastHeard.current = now;
              const local = toLocalRoom(msg.room, clock.current.sample(msg.sentAt, now));
              const outcome = joinOutcome(local, id);
              if (outcome === 'kicked') return fail('The host removed you from this party.');
              if (statusRef.current === 'connecting') {
                if (outcome === 'started') return fail('That party has already started. Ask the host for the next one.');
                if (outcome === 'full') return fail('That room is full.');
                if (outcome === 'waiting') return;
                pending.current.join = undefined;
                setStatus('live');
              }
              if (pending.current.report && hasReported(local, id)) pending.current.report = undefined;
              send({ type: 'set', room: local });
            });
            ch.on('broadcast', { event: 'closed' }, () => {
              if (run.current !== mine) return;
              // after the final standings the party is simply over: keep them on screen
              if (latestRoom.current?.phase === 'final') closeChannel();
              else fail('The host ended the party.');
            });
          },
          (ch) => {
            ch.track(presence).catch(() => {});
            // (re)introduce ourselves; harmless if already in
            sendAct(joinAction);
          },
        );
        if (run.current !== mine) return;
        if (!ok) return fail("Couldn't reach the party server. Check your internet and try again.");
        pending.current.join = joinAction;
        lastHeard.current = Date.now();
        later(JOIN_TIMEOUT_MS, () => {
          if (run.current === mine && statusRef.current === 'connecting')
            fail(`No party found with code ${roomCode}. Check the code with your host.`);
        });
      })();
    },
    [act, broadcast, closeChannel, fail, later, playerId, reset, setStatus, subscribe],
  );

  // A guest resends moves the host hasn't shown yet, and notices a host that went quiet.
  useEffect(() => {
    if (mode !== 'guest' || (status !== 'live' && status !== 'connecting')) return;
    const t = setInterval(() => {
      const id = myId.current;
      if (!id) return;
      for (const action of [pending.current.join, pending.current.report])
        if (action) broadcast('act', { action, from: id } satisfies ActMessage);
      if (
        statusRef.current === 'live' &&
        latestRoom.current?.phase !== 'final' &&
        Date.now() - lastHeard.current > HOST_GONE_MS
      )
        fail('Lost touch with the host. The party may have ended.');
    }, RESEND_MS);
    return () => clearInterval(t);
  }, [mode, status, broadcast, fail]);

  /* ---------- the host's clock (this phone runs it when hosting, online or practice) ---------- */

  const runsClock = mode === 'host' || mode === 'practice';
  const phase = room?.phase;
  const phaseAt = room?.phaseAt;
  const everyoneIn = room ? allReported(room) : false;
  const paused = room?.pausedAt != null;
  const endsAt = room?.phase === 'playing' ? roundEndsAt(room) : 0;

  useEffect(() => {
    if (!phase || !runsClock || paused) return;
    // The phase change is stamped when it happens, not when the timer is set.
    const wait = (ms: number, type: 'results' | 'next') => {
      const t = setTimeout(() => act({ type, now: Date.now() }), Math.max(0, ms));
      return () => clearTimeout(t);
    };
    if (phase === 'playing') return wait(everyoneIn ? ALL_DONE_MS : endsAt - Date.now(), 'results');
    if (phase === 'results') return wait(RESULTS_MS, 'next');
  }, [phase, phaseAt, everyoneIn, endsAt, act, runsClock, paused]);

  /* ---------- demo players play (practice only) ---------- */

  const index = room?.index;
  useEffect(() => {
    if (!room || phase !== 'playing' || mode !== 'practice' || paused) return;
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
        const ms = Math.round(at - startAt);
        return setTimeout(
          () => act({ type: 'report', id: p.id, round: room.index, points, answer: null, solved: hit, ms }),
          Math.max(0, at - Date.now()),
        );
      });
    return () => ts.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per round
  }, [phase, index, act, mode, paused]);

  /* ---------- moves ---------- */

  const value = useMemo<Party>(() => {
    const guest = mode === 'guest';
    /** A guest's own move goes to the host; everyone else applies it here. */
    const mine = (action: Action) => {
      if (guest) broadcast('act', { action, from: me } satisfies ActMessage);
      else act(action);
    };
    return {
      room,
      me,
      isHost: !!room && room.hostId === me,
      practice: mode === 'practice',
      status,
      error,
      code: room?.code ?? code,
      host,
      join,
      report: (points, answer, solved, ms) => {
        if (!room) return;
        const action: Action = { type: 'report', id: me, round: room.index, points, answer, solved, ms };
        if (guest) pending.current.report = action;
        mine(action);
      },
      setTeam: (teamId) => mine({ type: 'setTeam', id: me, teamId }),
      pause: () => mine({ type: 'pause', id: me, now: Date.now() }),
      resume: () => {
        if (!guest) act({ type: 'resume', id: me, now: Date.now() });
      },
      kick: (playerId) => {
        if (!guest) act({ type: 'kick', by: me, id: playerId });
      },
      shuffleTeams: () => {
        if (!guest) act({ type: 'shuffleTeams', seed: Math.random() });
      },
      updateSettings: (settings) => {
        if (!guest) act({ type: 'settings', settings });
      },
      start: () => {
        if (!room || guest) return;
        act({ type: 'start', seeds: makeSeeds(room.settings.rounds, Math.random), now: Date.now() });
      },
      playAgain: () => {
        if (!guest) act({ type: 'again' });
      },
      leave: () => {
        if (mode === 'host') reset({ event: 'closed', payload: {} });
        else if (guest && status === 'live')
          reset({ event: 'act', payload: { action: { type: 'leave', id: me }, from: me } satisfies ActMessage });
        else reset();
      },
    };
  }, [room, me, mode, status, error, code, host, join, act, broadcast, reset]);

  return <PartyContext value={value}>{children}</PartyContext>;
}
