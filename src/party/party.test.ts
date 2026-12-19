import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as castCall from '../games/cast-call/engine';
import * as emoji from '../games/emoji-talkies/engine';
import * as fill from '../games/fill-the-film/engine';
import * as song from '../games/guess-the-song/engine';
import * as hotCold from '../games/hot-and-cold/engine';
import * as jumble from '../games/jumble-rumble/engine';
import * as lit from '../games/lost-in-translation/engine';
import * as link from '../games/missing-link/engine';
import * as odd from '../games/odd-one-out/engine';
import * as plot from '../games/plot-call/engine';
import * as quiz from '../games/music-quiz/engine';
import * as poster from '../games/poster-puzzle/engine';
import * as ladder from '../games/release-ladder/engine';
import * as tune from '../games/tune-in/engine';

import {
  clampRounds,
  MAX_ROUNDS,
  PARTY_GAMES,
  partyGame,
  roundActions,
  roundOver,
  roundScore,
  type PlayState,
} from './games';
import {
  allReported,
  canStart,
  cleanRoomCode,
  createRoom,
  DEFAULT_SETTINGS,
  isRoomCode,
  makeCode,
  reducer,
  roundEndsAt,
  roundStartsAt,
  settingsFor,
  solvePlace,
  SPEED_BONUS,
  speedBonuses,
  standings,
  teamTotal,
  uniqueName,
  type Room,
} from './room';

const host = { id: 'h', name: 'Host' };

type Engine = { reducer: (s: never, a: never) => unknown; create: () => unknown };
const ENGINES: Record<string, Engine> = {
  'emoji-talkies': { reducer: emoji.reducer as never, create: emoji.createInitialState },
  'jumble-rumble': { reducer: jumble.reducer as never, create: jumble.createInitialState },
  'release-ladder': { reducer: ladder.reducer as never, create: ladder.createInitialState },
  'fill-the-film': { reducer: fill.reducer as never, create: fill.createInitialState },
  'guess-the-song': { reducer: song.reducer as never, create: song.createInitialState },
  'tune-in': { reducer: tune.reducer as never, create: tune.createInitialState },
  'music-director': { reducer: quiz.reducer as never, create: () => quiz.createInitialState('director') },
  'name-the-singer': { reducer: quiz.reducer as never, create: () => quiz.createInitialState('singer') },
  'poster-puzzle': { reducer: poster.reducer as never, create: poster.createInitialState },
  'hot-and-cold': { reducer: hotCold.reducer as never, create: hotCold.createInitialState },
  'star-pair': { reducer: castCall.reducer as never, create: () => castCall.createInitialState('stars') },
  'directors-cut': { reducer: castCall.reducer as never, create: () => castCall.createInitialState('director') },
  'missing-link': { reducer: link.reducer as never, create: link.createInitialState },
  'lost-in-translation': { reducer: lit.reducer as never, create: lit.createInitialState },
  'odd-one-out': { reducer: odd.reducer as never, create: odd.createInitialState },
  'the-gist': { reducer: plot.reducer as never, create: () => plot.createInitialState('gist') },
  'cast-list': { reducer: plot.reducer as never, create: () => plot.createInitialState('cast') },
};

/** What a phone holds at the start of a round: the earlier rounds' deals replayed, then this one. */
function phoneState(slug: string, seeds: number[], round: number, name: string) {
  const game = partyGame(slug)!;
  const engine = ENGINES[slug];
  let s = engine.create();
  for (let i = 0; i <= round; i++) {
    const actions = roundActions(game, { seed: seeds[i], name, seconds: game.defaultTime, startAt: 5000 });
    for (const a of i < round ? actions.slice(0, 2) : actions) s = engine.reducer(s as never, a as never);
  }
  return s as PlayState & { clock: { status: string }; settings: { mode: string } };
}

/** Drop what differs between two phones on purpose: the player's own name. */
const comparable = (s: PlayState) => JSON.stringify({ ...s, teams: s.teams.map((t) => ({ ...t, name: '' })) });

test('every hub game can be played in a party', () => {
  // Every hub game but Hum It, which needs one hummer and a room full of guessers.
  assert.equal(PARTY_GAMES.length, 17);
  for (const g of PARTY_GAMES) {
    assert.ok(ENGINES[g.slug], g.slug);
    assert.equal(clampRounds(g.defaultRounds), g.defaultRounds, g.slug);
    assert.ok(g.times.length === 0 || g.times.includes(g.defaultTime), g.slug);
    assert.ok(g.roundMs(g.defaultTime) > 0, g.slug);
  }
});

test('every phone gets the same puzzle each round, already running, in solo', () => {
  const seeds = [0.11, 0.42, 0.77];
  for (const g of PARTY_GAMES) {
    for (let round = 0; round < seeds.length; round++) {
      const a = phoneState(g.slug, seeds, round, 'Anu');
      const b = phoneState(g.slug, seeds, round, 'Bala');
      assert.equal(comparable(a), comparable(b), `${g.slug} round ${round + 1}`);
      assert.equal(a.phase, 'playing', `${g.slug} round ${round + 1}`);
      assert.equal(a.clock.status, 'running', g.slug);
      assert.equal(a.settings.mode, 'solo', g.slug);
      assert.equal(roundScore(a), 0, g.slug);
      assert.equal(roundOver(a), false, g.slug);
    }
    const first = phoneState(g.slug, seeds, 0, 'Anu');
    const second = phoneState(g.slug, seeds, 1, 'Anu');
    assert.ok(g.answer(first) == null || g.answer(first) !== g.answer(second), `${g.slug}: a new puzzle each round`);
  }
});

test('the host can pick any number of rounds, and the longest party still deals fresh puzzles', () => {
  assert.equal(clampRounds(0), 1);
  assert.equal(clampRounds(12), 12);
  assert.equal(clampRounds(99), MAX_ROUNDS);
  const seeds = Array.from({ length: MAX_ROUNDS }, (_, i) => (i * 0.37 + 0.05) % 1);
  for (const g of PARTY_GAMES) {
    const answers: string[] = [];
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const s = phoneState(g.slug, seeds, round, 'Anu');
      assert.equal(s.phase, 'playing', `${g.slug} round ${round + 1}`);
      // The music quizzes' answer is a person, who can have many songs: tell their rounds apart by song.
      const a = (s as { songId?: string }).songId ?? g.answer(s);
      if (a != null) answers.push(a);
    }
    assert.equal(new Set(answers).size, answers.length, `${g.slug}: no puzzle twice in ${MAX_ROUNDS} rounds`);
  }
  const room = reducer(lobby('solo'), { type: 'settings', settings: { rounds: 50 } });
  assert.equal(room.settings.rounds, MAX_ROUNDS);
});

test('a round scores what the game scores, e.g. a right title in Emoji Talkies', () => {
  const s = phoneState('emoji-talkies', [0.3], 0, 'Anu') as unknown as emoji.State;
  const title = emoji.puzzleById(s.puzzleId)!.title;
  const solved = emoji.reducer(s, { type: 'GUESS', text: title, now: 6000 });
  assert.ok(roundOver(solved));
  assert.ok(roundScore(solved) >= 90, String(roundScore(solved)));
  assert.equal(partyGame('emoji-talkies')!.answer(solved), title);
});

test('room codes are 4 easy-to-read characters', () => {
  const code = makeCode(Math.random);
  assert.ok(isRoomCode(code), code);
  assert.equal(cleanRoomCode(' kx7p '), 'KX7P');
  assert.equal(cleanRoomCode('io10ab'), 'AB', 'I, O, 1 and 0 are never in a code');
  assert.ok(!isRoomCode('KX7'));
});

function lobby(mode: 'solo' | 'teams'): Room {
  let room = createRoom('KX7P', host, { ...DEFAULT_SETTINGS, mode });
  room = reducer(room, { type: 'join', id: 'a', name: 'Anu' });
  room = reducer(room, { type: 'join', id: 'b', name: 'Bala' });
  room = reducer(room, { type: 'join', id: 'c', name: 'Chitti' });
  return room;
}

test('lobby: joining, team dealing, leaving and the start rule', () => {
  const solo = createRoom('KX7P', host);
  assert.equal(canStart(solo).ok, false, 'one player is not a party');
  const teams = lobby('teams');
  assert.deepEqual(
    teams.players.map((p) => p.teamId),
    ['t1', 't2', 't1', 't2'],
    'players are dealt to the smaller team',
  );
  assert.ok(canStart(teams).ok);
  const moved = reducer(teams, { type: 'setTeam', id: 'b', teamId: 't1' });
  assert.equal(moved.players.find((p) => p.id === 'b')?.teamId, 't1');
  const allOnOne = ['a', 'b', 'c'].reduce(
    (r, id) => reducer(r, { type: 'setTeam', id, teamId: 't1' }),
    reducer(teams, { type: 'setTeam', id: 'h', teamId: 't1' }),
  );
  assert.equal(canStart(allOnOne).ok, false, 'teams need players on two sides');
  assert.equal(reducer(teams, { type: 'leave', id: 'c' }).players.length, 3);
  assert.equal(reducer(teams, { type: 'leave', id: 'h' }).players.length, 4, 'the host cannot be removed');
  const three = reducer(teams, { type: 'settings', settings: { teamCount: 3 } });
  assert.deepEqual(
    three.players.map((p) => p.teamId),
    ['t1', 't2', 't3', 't1'],
  );
  const solo2 = reducer(teams, { type: 'settings', settings: { mode: 'solo' } });
  assert.ok(solo2.players.every((p) => p.teamId === null));
  assert.equal(solo2.teams.length, 0);
});

test('picking another game brings its own rounds and clock', () => {
  const room = reducer(lobby('teams'), { type: 'settings', settings: { game: 'music-director' } });
  assert.equal(room.settings.game, 'music-director');
  assert.equal(room.settings.seconds, 20);
  assert.equal(room.settings.mode, 'teams', 'the mode stays');
  assert.equal(room.teams.length, 2);
  const bad = reducer(lobby('solo'), { type: 'settings', settings: { game: 'nope' } });
  assert.equal(bad.settings.game, 'emoji-talkies', 'an unknown game falls back to the first');
});

test('a party: rounds, reports, results, next and final', () => {
  let room = reducer(lobby('solo'), { type: 'start', seeds: [0.1, 0.2], now: 1000 });
  assert.equal(room.phase, 'playing');
  assert.equal(roundStartsAt(room), 4000, 'a short countdown first');
  assert.equal(roundEndsAt(room), 4000 + 45_000 + 2500, "the game's clock, plus slack");
  room = reducer(room, { type: 'report', id: 'a', round: 0, points: 80, answer: null, solved: true, ms: 9000 });
  room = reducer(room, { type: 'report', id: 'h', round: 0, points: 95, answer: 'Okkadu', solved: true, ms: 5000 });
  room = reducer(room, { type: 'report', id: 'h', round: 0, points: 10, answer: 'x' });
  room = reducer(room, { type: 'report', id: 'b', round: 1, points: 50, answer: null });
  room = reducer(room, { type: 'report', id: 'z', round: 0, points: 50, answer: null });
  assert.deepEqual(room.scores[0], { a: 80, h: 95 }, 'one report each, this round, players only');
  assert.equal(room.answers[0], 'Okkadu');
  assert.equal(allReported(room), false);
  room = reducer(room, { type: 'results', now: 50_000 });
  assert.deepEqual(room.scores[0], { h: 145, a: 115, b: 0, c: 0 }, 'no report scores 0; the quickest get a bonus');
  assert.deepEqual(room.bonuses[0], { h: 50, a: 35 });
  assert.deepEqual(
    standings(room).map((s) => [s.name, s.total, s.rank]),
    [
      ['Host', 145, 1],
      ['Anu', 115, 2],
      ['Bala', 0, 3],
      ['Chitti', 0, 3],
    ],
  );
  assert.equal(reducer(room, { type: 'report', id: 'b', round: 0, points: 90, answer: null }), room, 'too late');
  room = reducer(room, { type: 'next', now: 56_000 });
  assert.equal(room.phase, 'playing');
  assert.equal(room.index, 1);
  ['h', 'a', 'b', 'c'].forEach((id, i) => {
    room = reducer(room, { type: 'report', id, round: 1, points: 40, answer: null, solved: true, ms: 1000 * (i + 1) });
  });
  assert.ok(allReported(room));
  room = reducer(room, { type: 'results', now: 70_000 });
  room = reducer(room, { type: 'next', now: 76_000 });
  assert.equal(room.phase, 'final');
  assert.equal(standings(room)[0].total, 145 + 40 + 50);
  room = reducer(room, { type: 'again' });
  assert.equal(room.phase, 'lobby');
  assert.deepEqual(room.scores, {});
  assert.equal(room.played, 1);
});

test('speed bonus: solvers ranked by time; unsolved and hints-only scores get none', () => {
  assert.deepEqual(speedBonuses({ x: 300, y: 100, z: 200 }), { y: 50, z: 35, x: 25 });
  const many = speedBonuses(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`p${i}`, i])));
  assert.equal(many.p7, SPEED_BONUS[SPEED_BONUS.length - 1], 'everyone past the list gets the last bonus');

  let room = reducer(lobby('solo'), { type: 'start', seeds: [0.1], now: 0 });
  room = reducer(room, { type: 'report', id: 'a', round: 0, points: 30, answer: null, solved: false, ms: 100 });
  room = reducer(room, { type: 'report', id: 'b', round: 0, points: 60, answer: null, solved: true, ms: 8000 });
  room = reducer(room, { type: 'report', id: 'c', round: 0, points: 100, answer: null, solved: true, ms: 4000 });
  assert.equal(solvePlace(room, 'c'), 1);
  assert.equal(solvePlace(room, 'b'), 2);
  assert.equal(solvePlace(room, 'a'), null);
  room = reducer(room, { type: 'results', now: 60_000 });
  assert.deepEqual(room.scores[0], { h: 0, a: 30, b: 95, c: 150 });
});

test('pause: anyone pauses, only the host resumes, and the clock picks up where it was', () => {
  let room = reducer(lobby('solo'), { type: 'start', seeds: [0.1, 0.2], now: 1000 });
  const ends = roundEndsAt(room);
  assert.equal(reducer(room, { type: 'resume', id: 'h', now: 2000 }), room, 'nothing to resume');
  room = reducer(room, { type: 'pause', id: 'a', now: 5000 });
  assert.equal(room.pausedAt, 5000);
  assert.equal(room.pausedBy, 'a');
  assert.equal(reducer(room, { type: 'pause', id: 'b', now: 6000 }), room, 'already paused');
  assert.equal(reducer(room, { type: 'results', now: 7000 }), room, 'the round waits while paused');
  assert.equal(reducer(room, { type: 'resume', id: 'a', now: 9000 }), room, 'only the host resumes');
  room = reducer(room, { type: 'resume', id: 'h', now: 15_000 });
  assert.equal(room.pausedAt, null);
  assert.equal(roundEndsAt(room), ends + 10_000, 'the round runs 10 s later');
  assert.equal(reducer(room, { type: 'pause', id: 'zz', now: 16_000 }), room, 'only players pause');
  const lobbyRoom = lobby('solo');
  assert.equal(reducer(lobbyRoom, { type: 'pause', id: 'h', now: 1 }), lobbyRoom, 'no pausing the lobby');
});

test('join names: trimmed, capped, and never the same as someone else\'s', () => {
  let room = createRoom('KX7P', host);
  room = reducer(room, { type: 'join', id: 'a', name: '  host  ' });
  room = reducer(room, { type: 'join', id: 'b', name: 'Host' });
  room = reducer(room, { type: 'join', id: 'c', name: '   ' });
  assert.deepEqual(
    room.players.map((p) => p.name),
    ['Host', 'host 2', 'Host 3', 'Player'],
  );
  room = reducer(room, { type: 'join', id: 'a', name: 'Ace' });
  assert.equal(room.players.find((p) => p.id === 'a')?.name, 'Ace', 'rejoining can change the alias');
  assert.equal(uniqueName(room.players, 'z', 'x'.repeat(40)).length, 20);
});

test('game options: defaults per game, picks kept, reset on a new game', () => {
  let room = createRoom('KX7P', host, settingsFor('release-ladder', { mode: 'solo', teamCount: 2 }));
  assert.deepEqual(room.settings.options, { size: 5, spread: 'easy' });
  room = reducer(room, { type: 'settings', settings: { options: { size: 6, spread: 'hard' } } });
  assert.deepEqual(room.settings.options, { size: 6, spread: 'hard' });
  room = reducer(room, { type: 'settings', settings: { options: { size: 99, spread: 'hard' } } });
  assert.deepEqual(room.settings.options, { size: 5, spread: 'hard' }, 'a bad pick falls back to the default');
  room = reducer(room, { type: 'settings', settings: { game: 'fill-the-film' } });
  assert.deepEqual(room.settings.options, { size: 6 });
  room = reducer(room, { type: 'settings', settings: { game: 'emoji-talkies' } });
  assert.deepEqual(room.settings.options, {});
});

test('team scores average their players, so team size gives no edge', () => {
  let room = createRoom('KX7P', host, { ...DEFAULT_SETTINGS, mode: 'teams' });
  room = reducer(room, { type: 'join', id: 'a', name: 'Anu' });
  room = reducer(room, { type: 'join', id: 'b', name: 'Bala' });
  // t1: Host + Bala, t2: Anu
  room = { ...room, phase: 'results', scores: { 0: { h: 100, b: 0, a: 60 } } };
  assert.equal(teamTotal(room, 't1'), 50);
  assert.equal(teamTotal(room, 't2'), 60);
  assert.deepEqual(
    standings(room).map((s) => [s.name, s.total, s.last]),
    [
      ['Mirchi Mavericks', 60, 60],
      ['Biryani Bandits', 50, 50],
    ],
  );
});

test('only the host can kick, only in the lobby, and a kicked player cannot rejoin', () => {
  let room = createRoom('KX7P', host, { ...DEFAULT_SETTINGS, mode: 'teams' });
  room = reducer(room, { type: 'join', id: 'a', name: 'Anu' });
  room = reducer(room, { type: 'join', id: 'b', name: 'Bala' });
  // A guest can't kick, and nobody can kick the host.
  assert.equal(reducer(room, { type: 'kick', by: 'a', id: 'b' }), room);
  assert.equal(reducer(room, { type: 'kick', by: host.id, id: host.id }), room);
  room = reducer(room, { type: 'kick', by: host.id, id: 'b' });
  assert.deepEqual(room.players.map((p) => p.id), [host.id, 'a']);
  assert.deepEqual(room.kicked, ['b']);
  assert.equal(reducer(room, { type: 'join', id: 'b', name: 'Bala' }), room);
  // Not mid-game.
  const playing = { ...room, phase: 'playing' as const };
  assert.equal(reducer(playing, { type: 'kick', by: host.id, id: 'a' }), playing);
});

test('shuffleTeams deals everyone into level teams, and only in teams mode', () => {
  let room = createRoom('KX7P', host, { ...DEFAULT_SETTINGS, mode: 'teams', teamCount: 2 });
  for (const [id, name] of [['a', 'Anu'], ['b', 'Bala'], ['c', 'Chitti'], ['d', 'Devi'], ['e', 'Esha']])
    room = reducer(room, { type: 'join', id, name });
  const seen = new Set<string>();
  for (const seed of [0.01, 0.2, 0.4, 0.6, 0.8, 0.99]) {
    const next = reducer(room, { type: 'shuffleTeams', seed });
    const sizes = next.teams.map((t) => next.players.filter((p) => p.teamId === t.id).length).sort();
    assert.deepEqual(sizes, [3, 3]);
    assert.equal(next.players.length, room.players.length);
    seen.add(next.teams.map((t) => next.players.filter((p) => p.teamId === t.id).map((p) => p.id).sort().join()).join('|'));
  }
  assert.ok(seen.size > 1, 'different seeds give different teams');
  const solo = createRoom('KX7P', host);
  assert.equal(reducer(solo, { type: 'shuffleTeams', seed: 0.5 }), solo);
});
