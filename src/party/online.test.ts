import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  codeTaken,
  createClockSync,
  isGuestAction,
  joinOutcome,
  makePlayerId,
  presenceList,
  toLocalRoom,
} from './online';
import { createRoom, MAX_PLAYERS, reducer } from './room';

test('player ids are prefixed and random', () => {
  const a = makePlayerId(Math.random);
  assert.match(a, /^p_[a-z0-9]{12}$/);
  assert.notEqual(a, makePlayerId(Math.random));
});

test('guests may only send their own join, leave, team and report', () => {
  assert.ok(isGuestAction({ type: 'join', id: 'g', name: 'G' }, 'g'));
  assert.ok(isGuestAction({ type: 'report', id: 'g', round: 0, points: 50, answer: null }, 'g'));
  assert.ok(isGuestAction({ type: 'setTeam', id: 'g', teamId: 't1' }, 'g'));
  assert.ok(isGuestAction({ type: 'leave', id: 'g' }, 'g'));
  // someone else's move
  assert.ok(!isGuestAction({ type: 'report', id: 'other', round: 0, points: 50, answer: null }, 'g'));
  // host-only moves
  assert.ok(!isGuestAction({ type: 'start', seeds: [1], now: 0 }, 'g'));
  assert.ok(!isGuestAction({ type: 'settings', settings: { rounds: 9 } }, 'g'));
  assert.ok(!isGuestAction({ type: 'results', now: 0 }, 'g'));
  assert.ok(!isGuestAction({ type: 'connection', id: 'g', connected: true }, 'g'));
});

test('clock sync keeps the quickest sample', () => {
  const clock = createClockSync();
  assert.equal(clock.offset, 0);
  // host 5 s ahead; messages take 300 ms, then 50 ms, then 400 ms
  assert.equal(clock.sample(10_000, 5_300), 4_700);
  assert.equal(clock.sample(20_000, 15_050), 4_950);
  assert.equal(clock.sample(30_000, 25_400), 4_950);
  clock.reset();
  assert.equal(clock.offset, 0);
});

test('toLocalRoom shifts the clock readings (phaseAt, pausedAt) only', () => {
  const room = { ...createRoom('ABCD', { id: 'h', name: 'H' }), phaseAt: 10_000, pausedAt: 12_000 };
  const local = toLocalRoom(room, 4_000);
  assert.equal(local.phaseAt, 6_000);
  assert.equal(local.pausedAt, 8_000);
  assert.deepEqual({ ...local, phaseAt: 0, pausedAt: 0 }, { ...room, phaseAt: 0, pausedAt: 0 });
  const lobby = createRoom('ABCD', { id: 'h', name: 'H' });
  assert.deepEqual(toLocalRoom(lobby, 4_000), lobby);
});

test('toLocalRoom fills in fields an older host leaves out', () => {
  const { finishes: _f, bonuses: _b, pausedAt: _p, pausedBy: _pb, played: _pl, ...old } = createRoom('ABCD', {
    id: 'h',
    name: 'H',
  });
  const local = toLocalRoom({ ...old, settings: { ...old.settings, options: undefined } } as never, 0);
  assert.deepEqual(local.finishes, {});
  assert.deepEqual(local.bonuses, {});
  assert.equal(local.pausedAt, null);
  assert.deepEqual(local.settings.options, {});
});

test('guests may pause, but not resume', () => {
  assert.ok(isGuestAction({ type: 'pause', id: 'g', now: 1 }, 'g'));
  assert.ok(!isGuestAction({ type: 'pause', id: 'h', now: 1 }, 'g'));
  assert.ok(!isGuestAction({ type: 'resume', id: 'g', now: 1 }, 'g'));
});

test('joinOutcome tells a guest whether they got in', () => {
  let room = createRoom('ABCD', { id: 'h', name: 'H' });
  assert.equal(joinOutcome(room, 'g'), 'waiting');
  room = reducer(room, { type: 'join', id: 'g', name: 'G' });
  assert.equal(joinOutcome(room, 'g'), 'in');
  assert.equal(joinOutcome({ ...room, phase: 'playing' }, 'late'), 'started');
  for (let i = room.players.length; i < MAX_PLAYERS; i++) room = reducer(room, { type: 'join', id: `x${i}`, name: 'X' });
  assert.equal(joinOutcome(room, 'late'), 'full');
});

test('presence: list and taken codes', () => {
  const state = {
    h: [{ id: 'h', name: 'Host', host: true }],
    g: [{ id: 'g', name: 'Guest', host: false }],
  };
  assert.deepEqual(
    presenceList(state).map((p) => p.id),
    ['h', 'g'],
  );
  assert.ok(codeTaken(state, 'me'));
  assert.ok(!codeTaken(state, 'h'));
  assert.ok(!codeTaken({ g: state.g }, 'me'));
});

test('joinOutcome tells a kicked guest they were removed', () => {
  let room = createRoom('ABCD', { id: 'h', name: 'H' });
  room = reducer(room, { type: 'join', id: 'g', name: 'G' });
  room = reducer(room, { type: 'kick', by: 'h', id: 'g' });
  assert.equal(joinOutcome(room, 'g'), 'kicked');
  assert.deepEqual(toLocalRoom({ ...room, kicked: undefined } as never, 0).kicked, []);
});
