import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createInitialState, reducer, songCount, validate, type Action, type State } from './engine';

const T0 = 1_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(mode: 'teams' | 'solo' = 'teams'): State {
  return reducer(createInitialState(), { type: 'START_GAME', mode, names: ['A', 'B', 'C'], rounds: 2, turnSeconds: 45, seed: 0.3 });
}

test('there are plenty of songs to hum', () => {
  assert.ok(songCount > 100, String(songCount));
});

test('the clock only starts once the hummer has looked', () => {
  let s = started();
  assert.equal(reducer(s, { type: 'START_TURN', now: T0 }).clock.status, 'ready');
  s = run(s, { type: 'PEEK' }, { type: 'START_TURN', now: T0 });
  assert.equal(s.clock.status, 'running');
});

test('song 100, movie 50, a steal goes to the other team', () => {
  let s = started();
  const go = (st: State) => run(st, { type: 'PEEK' }, { type: 'START_TURN', now: T0 });
  s = reducer(go(s), { type: 'JUDGE', verdict: 'song', seed: 0.1, now: T0 + 1000 });
  s = reducer(go(s), { type: 'JUDGE', verdict: 'movie', seed: 0.2, now: T0 + 1000 });
  s = reducer(go(s), { type: 'JUDGE', verdict: 'steal', stealTeamId: 't1', seed: 0.3, now: T0 + 1000 });
  assert.deepEqual(
    s.teams.map((t) => t.score),
    [150, 50, 0],
  );
  assert.equal(s.turn, 3);
  assert.equal(s.history.length, 3);
});

test('a team cannot steal its own song; time-up still lets the hummer judge', () => {
  let s = run(started(), { type: 'PEEK' }, { type: 'START_TURN', now: T0 });
  assert.equal(reducer(s, { type: 'JUDGE', verdict: 'steal', stealTeamId: 't1', seed: 0.1, now: T0 }), s);
  s = reducer(s, { type: 'TIME_UP', now: T0 + 45_000 });
  assert.equal(s.judging, true);
  s = reducer(s, { type: 'JUDGE', verdict: 'song', seed: 0.1, now: T0 + 60_000 });
  assert.equal(s.teams[0].score, 100);
});

test('the game ends after every team has hummed each round', () => {
  let s = started();
  for (let i = 0; i < 6; i++) s = run(s, { type: 'PEEK' }, { type: 'START_TURN', now: T0 }, { type: 'JUDGE', verdict: 'miss', seed: i / 7, now: T0 });
  assert.equal(s.phase, 'finished');
  assert.equal(new Set(s.history.map((h) => h.songId)).size, 6);
  assert.ok(validate(JSON.parse(JSON.stringify(s))));
});
