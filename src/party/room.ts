/**
 * A party room: the lobby, then rounds of one game played on everyone's own phone, then results.
 * A pure reducer, so the same rules run in practice mode on one phone and, online, on the
 * host's phone, which then shares the state with everyone.
 *
 * Each round, every phone plays the same puzzle (the host hands out the seeds) and reports
 * what it scored. The round ends when everyone has reported or its time is up. In teams,
 * a round gives each team the average of its players' points, so a bigger team has no edge.
 */
import { NAME_MAX } from '../lib/profile';
import { mulberry32, seedFrom, shuffle } from '../lib/random';
import { TEAM_COLORS, type Mode } from '../lib/teams';

import { clampRounds, gameOptions, partyGame, PARTY_GAMES, type Options } from './games';

export const TEAM_COUNT_OPTIONS = [2, 3, 4] as const;
export const MAX_PLAYERS = 12;
/** "Get ready" before each round, so every phone starts together. */
export const COUNTDOWN_MS = 3000;
/** Slack after a round's time, for a slow phone's last report to arrive. */
export const GRACE_MS = 2500;
/** How long the round's results stay up before the next round. */
export const RESULTS_MS = 6000;
/** Extra points for cracking a round first, second, third…; everyone after that gets the last. */
export const SPEED_BONUS = [50, 35, 25, 15, 10] as const;
export { NAME_MAX as MAX_NAME } from '../lib/profile';

/** Party team names: each starts with a different letter, like the game teams. */
export const PARTY_TEAMS = ['Biryani Bandits', 'Mirchi Mavericks', 'Climax Kings', 'Tollywood Tigers'] as const;

export type Settings = {
  mode: Mode;
  /** A game slug from PARTY_GAMES. */
  game: string;
  rounds: number;
  /** The game's clock, when it has one. */
  seconds: number;
  teamCount: (typeof TEAM_COUNT_OPTIONS)[number];
  /** The game's own setup choices (see PartyGame.options). */
  options: Options;
};

/** Settings for a game, keeping the mode and team count. */
export function settingsFor(slug: string, base: Pick<Settings, 'mode' | 'teamCount'>): Settings {
  const g = partyGame(slug) ?? PARTY_GAMES[0];
  return { ...base, game: g.slug, rounds: g.defaultRounds, seconds: g.defaultTime, options: gameOptions(g) };
}

export const DEFAULT_SETTINGS: Settings = settingsFor('emoji-talkies', { mode: 'solo', teamCount: 2 });

export type PartyTeam = { id: string; name: string; color: string };
export type Player = { id: string; name: string; teamId: string | null; color: string; connected: boolean };
export type Phase = 'lobby' | 'playing' | 'results' | 'final';

export type Room = {
  code: string;
  hostId: string;
  settings: Settings;
  teams: PartyTeam[];
  players: Player[];
  phase: Phase;
  /** One per round, handed out at the start. */
  seeds: number[];
  index: number;
  /** When the current phase began (ms, host clock). A round's play starts COUNTDOWN_MS later. */
  phaseAt: number;
  /** scores[round][playerId]: what each phone reported for that round. */
  scores: Record<number, Record<string, number>>;
  /** The round's answer, as the first phone to finish saw it. */
  answers: Record<number, string | null>;
  /** finishes[round][playerId]: how long that phone took (ms after the round started), for those who cracked it. */
  finishes: Record<number, Record<string, number>>;
  /** bonuses[round][playerId]: the speed bonus added to scores when the round closed. */
  bonuses: Record<number, Record<string, number>>;
  /** Set while someone has paused the game (host clock); the clock picks up from here on resume. */
  pausedAt: number | null;
  pausedBy: string | null;
  /** Games played in this room so far. */
  played: number;
  /** Players the host removed; they can't join this room again. */
  kicked: string[];
};

export type Action =
  | { type: 'join'; id: string; name: string }
  | { type: 'leave'; id: string }
  | { type: 'connection'; id: string; connected: boolean }
  | { type: 'setTeam'; id: string; teamId: string }
  | { type: 'kick'; by: string; id: string }
  | { type: 'shuffleTeams'; seed: number }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'start'; seeds: number[]; now: number }
  | { type: 'report'; id: string; round: number; points: number; answer: string | null; solved?: boolean; ms?: number }
  | { type: 'pause'; id: string; now: number }
  | { type: 'resume'; id: string; now: number }
  | { type: 'results'; now: number }
  | { type: 'next'; now: number }
  | { type: 'again' };

/* ---------- room codes ---------- */

/** No I, O, 0 or 1: they're easy to misread when a code is read out. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;

export function makeCode(rand: () => number): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length)]).join('');
}

/** Upper-cases and drops anything that can't be in a code; O and I read as 0 and 1 aren't valid, so they go too. */
export const cleanRoomCode = (raw: string) =>
  raw
    .toUpperCase()
    .split('')
    .filter((c) => CODE_ALPHABET.includes(c))
    .join('')
    .slice(0, CODE_LENGTH);

export const isRoomCode = (code: string) => code.length === CODE_LENGTH && cleanRoomCode(code) === code;

/** Seeds for a party's rounds. */
export const makeSeeds = (rounds: number, rand: () => number) => Array.from({ length: rounds }, () => rand());

/* ---------- setup ---------- */

/** Player colours come from the team palette; in teams a player wears the team colour. */
const playerColor = (index: number) => TEAM_COLORS[index % TEAM_COLORS.length];

export function makeTeams(count: number): PartyTeam[] {
  return PARTY_TEAMS.slice(0, count).map((name, i) => ({ id: `t${i + 1}`, name, color: TEAM_COLORS[i] }));
}

/** The team with the fewest players (first on ties). */
function smallestTeam(teams: PartyTeam[], players: Player[]): string | null {
  let best: string | null = null;
  let size = Infinity;
  for (const t of teams) {
    const n = players.filter((p) => p.teamId === t.id).length;
    if (n < size) {
      best = t.id;
      size = n;
    }
  }
  return best;
}

/** Re-deals players to teams in join order, keeping teams level. */
function dealTeams(players: Player[], teams: PartyTeam[]): Player[] {
  const out: Player[] = [];
  for (const p of players) {
    const teamId = teams.length ? smallestTeam(teams, out) : null;
    out.push({ ...p, teamId });
  }
  return out;
}

export function createRoom(
  code: string,
  host: { id: string; name: string },
  settings: Settings = DEFAULT_SETTINGS,
): Room {
  const teams = settings.mode === 'teams' ? makeTeams(settings.teamCount) : [];
  const players = dealTeams(
    [{ id: host.id, name: host.name, teamId: null, color: playerColor(0), connected: true }],
    teams,
  );
  return {
    code,
    hostId: host.id,
    settings,
    teams,
    players,
    phase: 'lobby',
    seeds: [],
    index: 0,
    phaseAt: 0,
    scores: {},
    answers: {},
    finishes: {},
    bonuses: {},
    pausedAt: null,
    pausedBy: null,
    played: 0,
    kicked: [],
  };
}

/** A name that isn't blank, isn't too long, and doesn't clash with anyone else's in the room. */
export function uniqueName(players: Player[], id: string, raw: string): string {
  const base = raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || 'Player';
  const taken = new Set(players.filter((p) => p.id !== id).map((p) => p.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/** Speed bonus per player for a round: solvers ranked by how fast they finished. */
export function speedBonuses(finishes: Record<string, number> = {}): Record<string, number> {
  const order = Object.entries(finishes).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  return Object.fromEntries(order.map(([id], i) => [id, SPEED_BONUS[Math.min(i, SPEED_BONUS.length - 1)]]));
}

/** This player's place among those who've cracked the current round so far (1-based), or null. */
export function solvePlace(room: Room, id: string): number | null {
  const round = room.finishes[room.index] ?? {};
  const mine = round[id];
  if (mine == null) return null;
  return Object.entries(round).filter(([pid, ms]) => ms < mine || (ms === mine && pid.localeCompare(id) < 0)).length + 1;
}

/* ---------- timing ---------- */

/** When the current round's play starts on every phone. */
export const roundStartsAt = (room: Room) => room.phaseAt + COUNTDOWN_MS;

/** When the room stops waiting for the current round. */
export function roundEndsAt(room: Room): number {
  const g = partyGame(room.settings.game);
  return roundStartsAt(room) + (g ? g.roundMs(room.settings.seconds) : 60_000) + GRACE_MS;
}

/* ---------- scoring ---------- */

export const playerTotal = (room: Pick<Room, 'scores'>, id: string) =>
  Object.values(room.scores).reduce((sum, r) => sum + (r[id] ?? 0), 0);

/** A team's points for one round: the average of its players'. */
function teamRound(room: Pick<Room, 'players'>, round: Record<string, number>, teamId: string) {
  const members = room.players.filter((p) => p.teamId === teamId);
  if (!members.length) return 0;
  return Math.round(members.reduce((s, p) => s + (round[p.id] ?? 0), 0) / members.length);
}

/** A team's score: for each round, the average of its players' points. */
export const teamTotal = (room: Pick<Room, 'scores' | 'players'>, teamId: string) =>
  Object.values(room.scores).reduce((sum, r) => sum + teamRound(room, r, teamId), 0);

export type Standing = { id: string; name: string; color: string; total: number; last: number; rank: number };

/** Players (solo) or teams, best first, with the points from the current round. */
export function standings(room: Room): Standing[] {
  const last = room.scores[room.index] ?? {};
  const rows =
    room.settings.mode === 'teams'
      ? room.teams.map((t) => ({
          id: t.id,
          name: t.name,
          color: t.color,
          total: teamTotal(room, t.id),
          last: teamRound(room, last, t.id),
        }))
      : room.players.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          total: playerTotal(room, p.id),
          last: last[p.id] ?? 0,
        }));
  const sorted = rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  // Ties share a rank: 1, 2, 2, 4.
  let rank = 0;
  return sorted.map((r, i) => {
    if (i === 0 || sorted[i - 1].total !== r.total) rank = i + 1;
    return { ...r, rank };
  });
}

/* ---------- lobby and round rules ---------- */

/** Who's in: everyone connected, and in teams every team that has players. */
export function canStart(room: Room): { ok: boolean; reason: string | null } {
  const here = room.players.filter((p) => p.connected);
  if (here.length < 2) return { ok: false, reason: 'Waiting for at least one more player' };
  if (room.settings.mode === 'teams') {
    const filled = room.teams.filter((t) => here.some((p) => p.teamId === t.id)).length;
    if (filled < 2) return { ok: false, reason: 'Each side needs a player: at least two teams' };
  }
  if (!partyGame(room.settings.game)) return { ok: false, reason: 'Pick a game' };
  return { ok: true, reason: null };
}

/** This player has sent in the current round's score. */
export const hasReported = (room: Room, id: string) => room.scores[room.index]?.[id] != null;

/** Everyone still connected has finished the current round. */
export function allReported(room: Room): boolean {
  const here = room.players.filter((p) => p.connected);
  return here.length > 0 && here.every((p) => hasReported(room, p.id));
}

export const isLastRound = (room: Room) => room.index >= room.seeds.length - 1;

/* ---------- reducer ---------- */

export function reducer(room: Room, action: Action): Room {
  switch (action.type) {
    case 'join': {
      const existing = room.players.find((p) => p.id === action.id);
      const name = uniqueName(room.players, action.id, action.name);
      if (existing) {
        if (existing.connected && existing.name === name) return room;
        return {
          ...room,
          players: room.players.map((p) => (p.id === action.id ? { ...p, name, connected: true } : p)),
        };
      }
      if (room.phase !== 'lobby' || room.players.length >= MAX_PLAYERS) return room;
      if (room.kicked.includes(action.id)) return room;
      const teamId = room.teams.length ? smallestTeam(room.teams, room.players) : null;
      const used = new Set(room.players.map((p) => p.color));
      const color = TEAM_COLORS.find((c) => !used.has(c)) ?? playerColor(room.players.length);
      return {
        ...room,
        players: [...room.players, { id: action.id, name, teamId, color, connected: true }],
      };
    }
    case 'leave':
      if (action.id === room.hostId) return room;
      // In the lobby a player who leaves is gone; mid-game they stay on the board, just disconnected.
      return room.phase === 'lobby'
        ? { ...room, players: room.players.filter((p) => p.id !== action.id) }
        : { ...room, players: room.players.map((p) => (p.id === action.id ? { ...p, connected: false } : p)) };
    case 'connection':
      return {
        ...room,
        players: room.players.map((p) => (p.id === action.id ? { ...p, connected: action.connected } : p)),
      };
    case 'setTeam':
      if (room.phase !== 'lobby' || !room.teams.some((t) => t.id === action.teamId)) return room;
      return { ...room, players: room.players.map((p) => (p.id === action.id ? { ...p, teamId: action.teamId } : p)) };
    case 'kick':
      // Only the host, only in the lobby, and never the host themselves.
      if (room.phase !== 'lobby' || action.by !== room.hostId || action.id === room.hostId) return room;
      if (!room.players.some((p) => p.id === action.id)) return room;
      return {
        ...room,
        players: room.players.filter((p) => p.id !== action.id),
        kicked: [...room.kicked, action.id],
      };
    case 'shuffleTeams':
      // Deals everyone out again in a random order, which keeps the teams level.
      if (room.phase !== 'lobby' || !room.teams.length) return room;
      return { ...room, players: dealTeams(shuffle(room.players, mulberry32(seedFrom(action.seed))), room.teams) };
    case 'settings': {
      if (room.phase !== 'lobby') return room;
      let settings = { ...room.settings, ...action.settings };
      settings.rounds = clampRounds(settings.rounds);
      // A new game brings its own rounds, clock and options.
      if (action.settings.game && action.settings.game !== room.settings.game)
        settings = settingsFor(settings.game, settings);
      else {
        const g = partyGame(settings.game);
        if (g) settings.options = gameOptions(g, settings.options);
      }
      const teamsChanged = settings.mode !== room.settings.mode || settings.teamCount !== room.settings.teamCount;
      if (!teamsChanged) return { ...room, settings };
      const teams = settings.mode === 'teams' ? makeTeams(settings.teamCount) : [];
      return { ...room, settings, teams, players: dealTeams(room.players, teams) };
    }
    case 'start':
      if (room.phase !== 'lobby' || !action.seeds.length || !canStart(room).ok) return room;
      return {
        ...room,
        // Players who dropped out in the lobby don't take part.
        players: room.players.filter((p) => p.connected),
        seeds: action.seeds,
        index: 0,
        phase: 'playing',
        phaseAt: action.now,
        scores: {},
        answers: {},
        finishes: {},
        bonuses: {},
        pausedAt: null,
        pausedBy: null,
      };
    case 'report': {
      // Late reports from an earlier round, or from someone not in the game, don't count.
      if (room.phase !== 'playing' || action.round !== room.index) return room;
      if (!room.players.some((p) => p.id === action.id) || hasReported(room, action.id)) return room;
      const points = Math.max(0, Math.round(action.points)) || 0;
      const solved = action.solved ?? points > 0;
      const ms = Math.max(0, Math.round(action.ms ?? 0)) || 0;
      return {
        ...room,
        scores: { ...room.scores, [room.index]: { ...room.scores[room.index], [action.id]: points } },
        finishes: solved
          ? { ...room.finishes, [room.index]: { ...room.finishes[room.index], [action.id]: ms } }
          : room.finishes,
        answers: { ...room.answers, [room.index]: room.answers[room.index] ?? action.answer },
      };
    }
    case 'results': {
      if (room.phase !== 'playing' || room.pausedAt != null) return room;
      // Anyone who didn't report scores 0 for the round; the quickest solvers get a bonus on top.
      const bonus = speedBonuses(room.finishes[room.index]);
      return {
        ...room,
        phase: 'results',
        phaseAt: action.now,
        scores: {
          ...room.scores,
          [room.index]: Object.fromEntries(
            room.players.map((p) => [p.id, (room.scores[room.index]?.[p.id] ?? 0) + (bonus[p.id] ?? 0)]),
          ),
        },
        bonuses: { ...room.bonuses, [room.index]: bonus },
      };
    }
    case 'pause':
      // Anyone in the game can pause a round or the standings.
      if ((room.phase !== 'playing' && room.phase !== 'results') || room.pausedAt != null) return room;
      if (!room.players.some((p) => p.id === action.id)) return room;
      return { ...room, pausedAt: action.now, pausedBy: action.id };
    case 'resume':
      // Only the host restarts the clock; everything timed shifts by the pause.
      if (room.pausedAt == null || action.id !== room.hostId) return room;
      return {
        ...room,
        phaseAt: room.phaseAt + Math.max(0, action.now - room.pausedAt),
        pausedAt: null,
        pausedBy: null,
      };
    case 'next':
      if (room.phase !== 'results' || room.pausedAt != null) return room;
      if (isLastRound(room)) return { ...room, phase: 'final', phaseAt: action.now };
      return { ...room, phase: 'playing', index: room.index + 1, phaseAt: action.now };
    case 'again':
      if (room.phase !== 'final') return room;
      return {
        ...room,
        phase: 'lobby',
        seeds: [],
        index: 0,
        phaseAt: 0,
        scores: {},
        answers: {},
        finishes: {},
        bonuses: {},
        pausedAt: null,
        pausedBy: null,
        played: room.played + 1,
      };
  }
}
