import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createInitialState, currentPoints, reducer, restore, songById, songCount, validate, type Action, type State } from './engine';

const T0 = 3_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(mode: 'teams' | 'solo' = 'teams'): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode, names: ['A', 'B'], turnSeconds: 45, seed: 0.3 });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('there are songs to deal, each with a clip', () => {
  assert.ok(songCount > 20);
  assert.match(songById(started().songId)!.preview, /^https:\/\//);
});

test('worth by furthest second heard: 100, 75, 50, 25; clue −15; minimum 5', () => {
  const at = (heard: number, clue = false, steal = false) => currentPoints({ heard, clue, steal });
  assert.deepEqual([at(0), at(5), at(6), at(10), at(11), at(20), at(21), at(30)], [100, 100, 75, 75, 50, 50, 25, 25]);
  assert.equal(at(3, true), 85);
  assert.deepEqual([at(5, false, true), at(10, false, true), at(20, false, true), at(30, false, true)], [50, 38, 25, 13]);
});

test('HEARD only moves forward, and only while the clock runs', () => {
  let s = started();
  s = run(s, { type: 'HEARD', seconds: 7.8 }, { type: 'HEARD', seconds: 2 });
  assert.equal(s.heard, 7);
  const paused = reducer(s, { type: 'PAUSE', now: T0 + 1_000 });
  assert.equal(reducer(paused, { type: 'HEARD', seconds: 20 }).heard, 7);
});

test('naming the movie scores by what was heard; wrong guesses are kept', () => {
  let s = run(started(), { type: 'HEARD', seconds: 8 }, { type: 'GUESS', text: 'zzz not a film', now: T0 + 1_000 });
  assert.deepEqual(s.wrong, ['zzz not a film']);
  s = reducer(s, { type: 'GUESS', text: songById(s.songId)!.movie, now: T0 + 2_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score, 75);
});

test('timeout: steal hears the clip from the top, clue cleared; then the round ends', () => {
  let s = run(started(), { type: 'HEARD', seconds: 25 }, { type: 'BUY_CLUE' });
  s = reducer(s, { type: 'TIME_UP', now: T0 + 45_000 });
  assert.ok(s.steal);
  assert.equal(s.heard, 0);
  assert.equal(s.clue, false);
  assert.equal(s.clock.durationMs, 23_000);
  s = run(s, { type: 'START_TURN', now: T0 + 50_000 }, { type: 'TIME_UP', now: T0 + 73_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.history[0].outcome, 'unsolved');
});

test('a clip that fails to load is replaced before the turn; failed clips are not dealt again this game', () => {
  let s = reducer(createInitialState(), { type: 'START_GAME', mode: 'solo', names: [], turnSeconds: 30, seed: 0.5 });
  const first = s.songId!;
  s = reducer(s, { type: 'SWAP_SONG', seed: 0.1, failed: true });
  assert.notEqual(s.songId, first);
  assert.deepEqual(s.failedIds, [first]);
  const running = reducer(s, { type: 'START_TURN', now: T0 });
  assert.equal(reducer(running, { type: 'SWAP_SONG', seed: 0.2, failed: true }), running);
});

test('save round-trips and validates', () => {
  const r = restore(JSON.parse(JSON.stringify(started())), T0 + 1_000);
  assert.equal(r.clock.status, 'paused');
  assert.ok(validate(r));
});
