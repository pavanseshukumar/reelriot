import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  bandOf,
  createInitialState,
  freezeSecret,
  pot,
  poolMovie,
  reducer,
  restore,
  searchMovies,
  secretPool,
  temperature,
  validate,
  yearChip,
  type Action,
  type PoolMovie,
  type State,
} from './engine';

const T0 = 9_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(mode: 'teams' | 'solo' = 'teams', seed = 0.3): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode, names: ['A', 'B'], rounds: 3, turnSeconds: 30, seed });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

/** A guessable movie that isn't the secret and shares nothing in particular. */
function decoy(s: State, skip: string[] = []): PoolMovie {
  return secretPool.find((m) => m.id !== s.secret!.id && !skip.includes(m.id))!;
}

test('the secret pool is well-known films with a director and two cast', () => {
  assert.ok(secretPool.length > 100);
  for (const m of secretPool) {
    assert.ok((m.year ?? 0) >= 2000 && m.links >= 4 && m.d.length >= 1 && m.c.length >= 2);
  }
});

test('temperature: the secret is 100, everything else 0 to 99; same director is at least 30', () => {
  const m = secretPool[0];
  const secret = freezeSecret(m);
  assert.equal(temperature(secret, m).temp, 100);
  for (const other of secretPool.slice(1, 80)) {
    const { temp, chips } = temperature(secret, other);
    assert.ok(temp >= 0 && temp <= 99);
    if (other.d.some((d) => m.d.includes(d))) {
      assert.ok(temp >= 30);
      assert.ok(chips.some((c) => c.kind === 'director'));
    }
  }
});

test('a rare shared actor is worth more than a character actor in hundreds of films', () => {
  const secret = freezeSecret(secretPool[0]);
  const weights = secret.cast.map((p) => p.w);
  assert.ok(weights.every((w) => w >= 2 && w <= 24));
  assert.ok(Math.max(...weights) > Math.min(...weights));
});

test('year chip and bands', () => {
  assert.equal(yearChip(2015, 2012), 'Secret is 3 years newer');
  assert.equal(yearChip(2015, 2016), 'Secret is 1 year older');
  assert.equal(yearChip(2015, 2015), 'Same year');
  assert.equal(yearChip(null, 2015), null);
  assert.equal(bandOf(0), 'Freezing');
  assert.equal(bandOf(24), 'Cold');
  assert.equal(bandOf(45), 'Hot');
  assert.equal(bandOf(99), 'Burning');
  assert.equal(bandOf(100), 'Found it');
});

test('search: exact first, then prefix, at most 6', () => {
  const hits = searchMovies('baahubali');
  assert.ok(hits.length >= 1 && hits.length <= 6);
  assert.ok(hits[0].title.toLowerCase().startsWith('baahubali'));
  assert.deepEqual(searchMovies('  '), []);
  const exact = searchMovies('Magadheera')[0];
  assert.equal(exact?.title, 'Magadheera');
});

test('a wrong guess lands on the board and the next team starts at once', () => {
  let s = started();
  const d = decoy(s);
  s = reducer(s, { type: 'GUESS', movieId: d.id, now: T0 + 5_000 });
  assert.equal(s.board.length, 1);
  assert.equal(s.board[0].teamId, s.teams[0].id);
  assert.equal(s.activeTeam, 1);
  assert.equal(s.clock.status, 'running');
  assert.equal(s.clock.endsAt, T0 + 5_000 + 30_000);
  assert.equal(pot(s), 96);
});

test('guessing a movie already on the board says so on the same clock', () => {
  let s = started();
  const d = decoy(s);
  s = reducer(s, { type: 'GUESS', movieId: d.id, now: T0 });
  const before = s;
  s = reducer(s, { type: 'GUESS', movieId: d.id, now: T0 + 1_000 });
  assert.equal(s.lastEvent?.type, 'already');
  assert.equal(s.activeTeam, before.activeTeam);
  assert.equal(s.clock, before.clock);
  assert.equal(s.board.length, 1);
});

test('hints cost 10 off the pot, once each; the finder takes the pot', () => {
  let s = started();
  s = run(s, { type: 'BUY_HINT', hint: 'decade' }, { type: 'BUY_HINT', hint: 'decade' }, { type: 'BUY_HINT', hint: 'star' });
  assert.deepEqual(s.hints, ['decade', 'star']);
  const d = decoy(s);
  s = reducer(s, { type: 'GUESS', movieId: d.id, now: T0 });
  assert.equal(pot(s), 100 - 4 - 20);
  s = reducer(s, { type: 'GUESS', movieId: s.secret!.id, now: T0 + 1_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[1].score, 76);
  assert.equal(s.history[0].outcome, 'solved');
});

test('the pot never drops below 20', () => {
  let s = started();
  const used: string[] = [];
  for (let i = 0; i < 25; i++) {
    const d = decoy(s, used);
    used.push(d.id);
    s = reducer(s, { type: 'GUESS', movieId: d.id, now: T0 });
  }
  assert.equal(pot(s), 20);
});

test('timeout: teams get a ready card; solo reveals and ends the round', () => {
  let s = started();
  assert.equal(reducer(s, { type: 'TIME_UP', now: T0 + 30_000, clockId: s.clockId - 1 }), s, 'stale timer ignored');
  s = reducer(s, { type: 'TIME_UP', now: T0 + 30_000, clockId: s.clockId });
  assert.equal(s.activeTeam, 1);
  assert.equal(s.clock.status, 'ready');

  let solo = started('solo');
  solo = reducer(solo, { type: 'TIME_UP', now: T0 + 30_000, clockId: solo.clockId });
  assert.equal(solo.phase, 'roundOver');
  assert.equal(solo.history[0].outcome, 'unsolved');
});

test('rounds rotate the opening team, avoid repeat secrets and end the game', () => {
  let s = started();
  const seen = [s.secret!.id];
  s = reducer(s, { type: 'REVEAL' });
  s = reducer(s, { type: 'NEXT_ROUND', seed: 0.7 });
  assert.equal(s.round, 2);
  assert.equal(s.activeTeam, 1);
  assert.ok(!seen.includes(s.secret!.id));
  s = run(s, { type: 'REVEAL' }, { type: 'NEXT_ROUND', seed: 0.1 }, { type: 'REVEAL' }, { type: 'NEXT_ROUND', seed: 0.2 });
  assert.equal(s.phase, 'finished');
  assert.equal(s.history.length, 3);
});

test('save round-trips without the pool and validates', () => {
  const s = run(started(), { type: 'GUESS', movieId: decoy(started()).id, now: T0 });
  const r = restore(JSON.parse(JSON.stringify(s)), T0 + 2_000);
  assert.equal(r.clock.status, 'paused');
  assert.ok(validate(r));
  assert.ok(poolMovie(r.secret!.id));
});
