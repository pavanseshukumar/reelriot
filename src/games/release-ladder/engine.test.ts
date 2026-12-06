import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  activeTeamIndex,
  createInitialState,
  dealLadder,
  movieById,
  reducer,
  restore,
  roundOf,
  scoreLadder,
  sortedByYear,
  validate,
  type State,
} from './engine';

const T0 = 9_000_000;
const yearOf = (id: string) => movieById(id)!.year!;

function started(turnSeconds: 0 | 30 | 60 | 90 = 60, names = ['A', 'B']): State {
  const s = reducer(createInitialState(), {
    type: 'START_GAME',
    mode: 'teams',
    names,
    size: 5,
    turnSeconds,
    spread: 'easy',
    seed: 0.3,
  });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('deals respect the spread and are never already in order', () => {
  for (let i = 0; i < 40; i++) {
    for (const [size, gap] of [
      [4, 5],
      [6, 2],
      [5, 1],
    ]) {
      const ladder = dealLadder(size, gap, [], i / 40);
      assert.equal(ladder.length, size);
      const years = ladder.map(yearOf);
      for (let a = 0; a < years.length; a++)
        for (let b = a + 1; b < years.length; b++) assert.ok(Math.abs(years[a] - years[b]) >= gap);
      assert.notDeepEqual(ladder, sortedByYear(ladder));
    }
  }
});

test('recent movies are avoided when possible', () => {
  const first = dealLadder(5, 5, [], 0.5);
  const second = dealLadder(5, 5, first, 0.5);
  assert.equal(second.filter((id) => first.includes(id)).length, 0);
});

test('scoring: 10 a rung, +20 for perfect', () => {
  const ladder = dealLadder(5, 5, [], 0.1);
  const sorted = sortedByYear(ladder);
  assert.deepEqual(scoreLadder(sorted), { correct: [true, true, true, true, true], points: 70, perfect: true });
  const swapped = [sorted[1], sorted[0], ...sorted.slice(2)];
  assert.equal(scoreLadder(swapped).points, 30);
});

test('moving rungs into order then locking in scores a perfect ladder', () => {
  let s = started();
  const target = sortedByYear(s.ladder);
  for (let i = 0; i < target.length; i++) {
    s = reducer(s, { type: 'MOVE', from: s.ladder.indexOf(target[i]), to: i });
  }
  assert.deepEqual(s.ladder, target);
  s = reducer(s, { type: 'LOCK_IN' });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.result?.points, 70);
  assert.equal(s.teams[0].score, 70);
  assert.equal(s.lastEvent?.type, 'perfect');
});

test('time up locks in whatever order is there; untimed never times out', () => {
  const timed = reducer(started(30), { type: 'TIME_UP', now: T0 + 30_000 });
  assert.equal(timed.phase, 'roundOver');
  assert.equal(timed.lastEvent?.type, 'timeout');

  const untimed = started(0);
  assert.equal(reducer(untimed, { type: 'TIME_UP', now: T0 + 10_000_000 }), untimed);
});

test('pattern B: every team plays once per round, in order', () => {
  let s = started(60, ['A', 'B', 'C']);
  const seen: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    seen.push([roundOf(s), activeTeamIndex(s)]);
    s = reducer(s, { type: 'LOCK_IN' });
    s = reducer(reducer(s, { type: 'NEXT_TURN', seed: i / 6 }), { type: 'START_TURN', now: T0 });
  }
  assert.deepEqual(seen, [
    [1, 0],
    [1, 1],
    [1, 2],
    [2, 0],
    [2, 1],
    [2, 2],
  ]);
});

test('moves are ignored before Start and after lock-in; save round-trips', () => {
  const ready = reducer(started(), { type: 'LOCK_IN' });
  const next = reducer(ready, { type: 'NEXT_TURN', seed: 0.7 });
  assert.equal(reducer(next, { type: 'MOVE', from: 0, to: 1 }), next);
  const r = restore(JSON.parse(JSON.stringify(reducer(next, { type: 'START_TURN', now: T0 }))), T0 + 5_000);
  assert.equal(r.clock.status, 'paused');
  assert.ok(validate(r));
});
