import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createInitialState, currentPoints, movieById, movieCount, reducer, restore, shownPeople, validate, type Action, type Kind, type State } from './engine';

const T0 = 9_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(kind: Kind, mode: 'teams' | 'solo' = 'teams'): State {
  const s = reducer(createInitialState(kind), { type: 'START_GAME', mode, names: ['A', 'B'], turnSeconds: 30, seed: 0.3 });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('both games have plenty of movies', () => {
  assert.ok(movieCount('stars') > 150, `stars: ${movieCount('stars')}`);
  assert.ok(movieCount('director') > 150, `director: ${movieCount('director')}`);
});

test('Star Pair: two stars, then up to two more; each costs 20', () => {
  let s = started('stars');
  const movie = movieById(s.movieId)!;
  assert.equal(shownPeople('stars', movie, s.extra).length, 2);
  s = run(s, { type: 'ADD_STAR' }, { type: 'ADD_STAR' });
  assert.equal(s.extra, 2);
  assert.equal(reducer(s, { type: 'ADD_STAR' }), s, 'only two extra stars');
  const people = shownPeople('stars', movie, s.extra);
  assert.equal(people.length, 4);
  assert.equal(new Set(people.map((p) => p.name)).size, 4, 'four different people');
  assert.equal(currentPoints(s), 60);
  s = reducer(s, { type: 'BUY_CLUE', clue: 'year' });
  assert.equal(currentPoints(s), 45);
});

test("Director's Cut: director + one star, one extra star, no director clue", () => {
  let s = started('director');
  const movie = movieById(s.movieId)!;
  const shown = shownPeople('director', movie, 0);
  assert.deepEqual(shown.map((p) => p.role), ['director', 'star']);
  s = reducer(s, { type: 'ADD_STAR' });
  assert.equal(reducer(s, { type: 'ADD_STAR' }), s);
  assert.equal(currentPoints(s), 70);
  assert.equal(reducer(s, { type: 'BUY_CLUE', clue: 'director' }), s);
});

test('a right title scores; a wrong one is listed', () => {
  let s = started('stars');
  const movie = movieById(s.movieId)!;
  s = reducer(s, { type: 'GUESS', text: 'zzzz not a film', now: T0 + 1000 });
  assert.equal(s.wrong.length, 1);
  s = reducer(s, { type: 'ADD_STAR' });
  s = reducer(s, { type: 'GUESS', text: movie.title, now: T0 + 2000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score, 80);
});

test('time up hands a half-points steal to the next team', () => {
  let s = started('stars');
  s = run(s, { type: 'ADD_STAR' }, { type: 'TIME_UP', now: T0 + 30_000 });
  assert.ok(s.steal);
  assert.equal(s.activeTeam, 1);
  assert.equal(s.extra, 1, 'the steal keeps what was shown');
  assert.equal(currentPoints(s), 40);
  s = run(s, { type: 'START_TURN', now: T0 + 40_000 }, { type: 'TIME_UP', now: T0 + 55_000 });
  assert.equal(s.phase, 'roundOver');
});

test('save round-trips', () => {
  const s = started('director');
  const r = restore(JSON.parse(JSON.stringify(s)), T0 + 1000);
  assert.ok(validate(r));
  assert.equal(r.clock.status, 'paused');
});
