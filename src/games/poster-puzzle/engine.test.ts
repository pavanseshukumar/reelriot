import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createInitialState,
  currentPoints,
  posterById,
  posterCount,
  reducer,
  restore,
  stageAt,
  tileLayout,
  TILES,
  validate,
  type Action,
  type State,
} from './engine';

const T0 = 5_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(mode: 'teams' | 'solo' = 'teams'): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode, names: ['A', 'B'], turnSeconds: 60, seed: 0.42 });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('the pool has hundreds of posters, all from Wikimedia', () => {
  assert.ok(posterCount > 300);
  const s = started();
  assert.match(posterById(s.posterId)!.poster, /^https:\/\/upload\.wikimedia\.org\//);
});

test('tile layout: stage 0 has nothing in place, stage 1 has exactly half; stable per id', () => {
  for (const id of ['wd-Q1', 'wd-Q13897247', 'wd-Q60424165']) {
    const s0 = tileLayout(id, 0);
    const s1 = tileLayout(id, 1);
    assert.deepEqual([...s0].sort((a, b) => a - b), Array.from({ length: TILES }, (_, i) => i));
    assert.deepEqual([...s1].sort((a, b) => a - b), Array.from({ length: TILES }, (_, i) => i));
    assert.equal(s0.filter((v, i) => v === i).length, 0);
    assert.equal(s1.filter((v, i) => v === i).length, TILES / 2);
    assert.deepEqual(tileLayout(id, 0), s0);
  }
});

test('stage changes halfway; points 100 then 50, minus 15 per clue', () => {
  let s = started();
  assert.equal(stageAt(s, T0 + 29_000), 0);
  assert.equal(stageAt(s, T0 + 30_000), 1);
  assert.equal(currentPoints(s, T0 + 10_000), 100);
  assert.equal(currentPoints(s, T0 + 40_000), 50);
  s = run(s, { type: 'BUY_CLUE', clue: 'year' }, { type: 'BUY_CLUE', clue: 'year' });
  assert.deepEqual(s.clues, ['year']);
  assert.equal(currentPoints(s, T0 + 10_000), 85);
});

test('right guess scores at the moment it was made', () => {
  let s = started();
  s = reducer(s, { type: 'GUESS', text: 'definitely not it', now: T0 + 1_000 });
  assert.deepEqual(s.wrong, ['definitely not it']);
  s = reducer(s, { type: 'GUESS', text: posterById(s.posterId)!.title.toLowerCase(), now: T0 + 35_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score, 50);
});

test('timeout opens a steal: sharpest stage, half time, half points', () => {
  let s = started();
  s = reducer(s, { type: 'TIME_UP', now: T0 + 60_000 });
  assert.ok(s.steal);
  assert.equal(s.activeTeam, 1);
  assert.equal(s.clock.durationMs, 30_000);
  s = reducer(s, { type: 'START_TURN', now: T0 + 70_000 });
  assert.equal(stageAt(s, T0 + 70_000), 1);
  assert.equal(currentPoints(s, T0 + 71_000), 50);
  assert.equal(currentPoints(s, T0 + 90_000), 25);
  s = reducer(s, { type: 'TIME_UP', now: T0 + 100_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.history[0].outcome, 'unsolved');
});

test('solo timeout ends the round with no steal', () => {
  let s = started('solo');
  s = reducer(s, { type: 'TIME_UP', now: T0 + 60_000 });
  assert.equal(s.phase, 'roundOver');
});

test('a poster that fails to load is replaced before the turn, and is skipped for the game', () => {
  let s = reducer(createInitialState(), { type: 'START_GAME', mode: 'teams', names: ['A', 'B'], turnSeconds: 45, seed: 0.1 });
  const first = s.posterId!;
  s = reducer(s, { type: 'SWAP_POSTER', seed: 0.9, failed: true });
  assert.notEqual(s.posterId, first);
  assert.deepEqual(s.failedIds, [first]);
  const running = reducer(s, { type: 'START_TURN', now: T0 });
  assert.equal(reducer(running, { type: 'SWAP_POSTER', seed: 0.3, failed: true }), running);
  // Next rounds rotate the starting team and never deal the failed poster.
  let r = running;
  for (let i = 0; i < 21; i++) r = run(r, { type: 'GIVE_UP' }, { type: 'NEXT_ROUND', seed: i / 21 }, { type: 'START_TURN', now: T0 });
  assert.ok(!r.history.some((h) => h.itemId === first));
  assert.equal(r.startTeam, 1);
});

test('save round-trips and validates', () => {
  const r = restore(JSON.parse(JSON.stringify(started())), T0 + 2_000);
  assert.equal(r.clock.status, 'paused');
  assert.ok(validate(r));
});
