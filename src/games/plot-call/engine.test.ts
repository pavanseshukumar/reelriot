import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createInitialState, currentPoints, linesFor, movieById, movieCount, reducer, validate, type Kind, type State } from './engine';

const T0 = 5_000_000;

function started(kind: Kind, seed = 0.4, mode: 'teams' | 'solo' = 'teams'): State {
  const s = reducer(createInitialState(kind), { type: 'START_GAME', mode, names: ['A', 'B'], turnSeconds: 45, seed });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('both games have plenty of movies', () => {
  assert.ok(movieCount('gist') > 150, `gist: ${movieCount('gist')}`);
  assert.ok(movieCount('cast') > 150, `cast: ${movieCount('cast')}`);
});

test('no line gives the title away', () => {
  for (const kind of ['gist', 'cast'] as Kind[]) {
    for (const seed of [0.02, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
      const m = movieById(started(kind, seed).movieId)!;
      const head = m.title.split(':')[0].toLowerCase();
      for (const line of linesFor(kind, m)) {
        assert.ok(!line.toLowerCase().includes(head) || head.length < 4, `${kind} ${m.title}: ${line}`);
      }
    }
  }
});

test('each extra line and clue costs points; the title scores', () => {
  let s = started('cast');
  assert.equal(currentPoints(s), 100);
  s = reducer(s, { type: 'MORE' });
  s = reducer(s, { type: 'BUY_CLUE', clue: 'year' });
  assert.equal(s.shown, 2);
  assert.equal(currentPoints(s), 100 - 15 - 15);
  s = reducer(s, { type: 'GUESS', text: 'Not A Real Film', now: T0 + 1000 });
  assert.equal(s.wrong.length, 1);
  s = reducer(s, { type: 'GUESS', text: movieById(s.movieId)!.title, now: T0 + 2000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score, 70);
});

test('the gist reveals no more lines than it has; time-up passes a half-points steal', () => {
  let s = started('gist', 0.7);
  const n = linesFor('gist', movieById(s.movieId)).length;
  for (let i = 0; i < 10; i++) s = reducer(s, { type: 'MORE' });
  assert.equal(s.shown, n);
  s = reducer(s, { type: 'TIME_UP', now: T0 + 45_000 });
  assert.equal(s.steal, true);
  assert.equal(s.shown, n, 'the steal sees everything shown');
  s = reducer(s, { type: 'START_TURN', now: T0 + 50_000 });
  s = reducer(s, { type: 'GUESS', text: movieById(s.movieId)!.title, now: T0 + 51_000 });
  assert.equal(s.teams[1].score, currentPoints({ kind: 'gist', shown: n, clues: [], steal: true }));
  assert.ok(validate(JSON.parse(JSON.stringify(s))));
});
