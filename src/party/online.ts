/**
 * Online party rooms over Supabase Realtime. There are no accounts: players are just names. One public channel per room code.
 *
 * The host's phone runs the room (the reducer and the clock in room.ts) and broadcasts the whole
 * room on every change, plus a heartbeat. Guests send their own moves (join, team, report, pause, leave)
 * to the host, and resend them until the host's room shows them. These are the pure pieces of
 * that protocol, kept apart from React and the network so they can be tested.
 */
import { MAX_PLAYERS, type Action, type Room } from './room';

export const channelName = (code: string) => `reelriot-party:${code}`;

/** The host resends the room this often, so a guest that missed a message catches up. */
export const HEARTBEAT_MS = 3000;
/** A guest resends a move the host hasn't shown yet this often. */
export const RESEND_MS = 2000;
/** A guest gives up on a code that nobody answers after this long. */
export const JOIN_TIMEOUT_MS = 8000;
/** A guest that hears nothing from the host for this long treats the party as over. */
export const HOST_GONE_MS = 20_000;
/** A new host listens this long for another host already using the code. */
export const CODE_CHECK_MS = 1200;

/** What each phone shares about itself in the channel's presence. */
export type Presence = { id: string; name: string; host: boolean };

/** Broadcast events. */
export type StateMessage = { room: Room; sentAt: number };
export type ActMessage = { action: Action; from: string };

/** A player id for this install: random, not tied to an account. */
export function makePlayerId(rand: () => number): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return `p_${Array.from({ length: 12 }, () => chars[Math.floor(rand() * chars.length)]).join('')}`;
}

/**
 * Moves a guest may send, and only about itself. Settings, start, results and the rest are the
 * host's alone. (Without accounts this keeps honest phones in their lane; it isn't security.)
 */
export function isGuestAction(action: Action, from: string): boolean {
  switch (action.type) {
    case 'join':
    case 'leave':
    case 'setTeam':
    case 'report':
    case 'pause':
      return action.id === from;
    default:
      return false;
  }
}

/**
 * Estimates how far the host's clock is ahead of this phone's. Each room message carries the
 * host's send time; host time minus arrival time is the clock gap less the message's travel time,
 * so the largest sample is the best estimate (the quickest message).
 */
export function createClockSync() {
  let offset: number | null = null;
  return {
    sample(sentAt: number, receivedAt: number): number {
      const s = sentAt - receivedAt;
      offset = offset === null ? s : Math.max(offset, s);
      return offset;
    },
    get offset() {
      return offset ?? 0;
    },
    reset() {
      offset = null;
    },
  };
}

/** The host's room in this phone's time: phaseAt and pausedAt are its only clock readings. */
export const toLocalRoom = (room: Room, offset: number): Room => ({
  ...room,
  // A host on an older app version may not send the newer fields.
  settings: { ...room.settings, options: room.settings.options ?? {} },
  finishes: room.finishes ?? {},
  bonuses: room.bonuses ?? {},
  pausedBy: room.pausedBy ?? null,
  played: room.played ?? 0,
  kicked: room.kicked ?? [],
  phaseAt: room.phaseAt ? room.phaseAt - offset : room.phaseAt,
  pausedAt: room.pausedAt != null ? room.pausedAt - offset : null,
});

/** Where a guest stands, from the room the host sent. */
export type JoinOutcome = 'in' | 'waiting' | 'started' | 'full' | 'kicked';

export function joinOutcome(room: Room, me: string): JoinOutcome {
  if (room.players.some((p) => p.id === me)) return 'in';
  if (room.kicked.includes(me)) return 'kicked';
  if (room.phase !== 'lobby') return 'started';
  if (room.players.length >= MAX_PLAYERS) return 'full';
  return 'waiting';
}

/** Everyone in the channel, from Supabase's presence state (one entry per key). */
export function presenceList(state: Record<string, Presence[]>): Presence[] {
  return Object.values(state)
    .map((list) => list[0])
    .filter((p): p is Presence => !!p && typeof p.id === 'string');
}

/** Another phone is already hosting this code. */
export const codeTaken = (state: Record<string, Presence[]>, me: string) =>
  presenceList(state).some((p) => p.host && p.id !== me);
