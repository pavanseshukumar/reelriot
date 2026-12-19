import assert from 'node:assert/strict';
import { test } from 'node:test';

import { commonPeople, personName } from '../missing-link/engine';
import { createInitialState, linkedFilms, reducer, restore, validate, worthNow, type Action, type State } from './engine';

const T0 = 9_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(seed = 0.4, mode: 'teams' | 'solo' = 'teams'): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode, names: ['A', 'B'], turnSeconds: 45, seed });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('every dealt puzzle: four films, only the linked three share anyone', () => {
  for (const seed of [0.03, 0.17, 0.33, 0.5, 0.66, 0.81, 0.97]) {
    const p = started(seed).puzzle!;
    assert.equal(new Set(p.films).size, 4);
    assert.ok(commonPeople(linkedFilms(p)).includes(p.person));
    for (const left of linkedFilms(p)) {
      assert.deepEqual(commonPeople(p.films.filter((id) => id !== left)), [], 'only one trio shares a person');
    }
  }
});

test('tapping the odd one scores 100 and ends the round with the link on record', () => {
  let s = started();
  const p = s.puzzle!;
  assert.equal(worthNow(s), 100);
  s = reducer(s, { type: 'PICK', filmId: p.oddId, now: T0 + 1000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score, 100);
  assert.equal(s.history.at(-1)!.label, personName(p.person));
});

test('a wrong tap gives the next team a steal at half points', () => {
  let s = started(0.6);
  const p = s.puzzle!;
  const wrongFilm = linkedFilms(p)[0];
  s = reducer(s, { type: 'PICK', filmId: wrongFilm, now: T0 + 1000 });
  assert.equal(s.steal, true);
  assert.equal(s.activeTeam, 1);
  assert.deepEqual(s.struck, [wrongFilm]);
  s = run(s, { type: 'START_TURN', now: T0 + 5000 }, { type: 'PICK', filmId: wrongFilm, now: T0 + 6000 });
  assert.equal(s.phase, 'playing', 'a struck film cannot be tapped again');
  s = reducer(s, { type: 'PICK', filmId: p.oddId, now: T0 + 6000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[1].score, 50);
});

test('a missed steal ends the round with no points, and the link is still on record', () => {
  let s = started(0.3);
  const p = s.puzzle!;
  const [a, b] = linkedFilms(p);
  s = run(s, { type: 'PICK', filmId: a, now: T0 + 1000 }, { type: 'START_TURN', now: T0 + 2000 }, { type: 'PICK', filmId: b, now: T0 + 3000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score + s.teams[1].score, 0);
  assert.equal(s.history.at(-1)!.label, personName(p.person));
});

test('solo: time running out ends the round', () => {
  let s = started(0.2, 'solo');
  s = reducer(s, { type: 'TIME_UP', now: T0 + 45_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score, 0);
});

test('the rounds setting ends the game; leaving it out plays on', () => {
  let s = reducer(createInitialState(), { type: 'START_GAME', mode: 'solo', names: [], turnSeconds: 45, rounds: 2, seed: 0.5 });
  for (let r = 0; r < 2; r++) s = run(s, { type: 'GIVE_UP' }, { type: 'NEXT_ROUND', seed: 0.1 + r / 10 });
  assert.equal(s.phase, 'finished');
  let e = started(0.5, 'solo');
  for (let r = 0; r < 12; r++) e = run(e, { type: 'GIVE_UP' }, { type: 'NEXT_ROUND', seed: 0.1 + r / 20 });
  assert.equal(e.phase, 'playing');
  assert.equal(e.round, 13);
});

test('rounds deal new puzzles, and a save round-trips', () => {
  let s = started(0.7);
  const first = s.puzzle!.linkId;
  s = run(s, { type: 'GIVE_UP' }, { type: 'NEXT_ROUND', seed: 0.21 });
  assert.notEqual(s.puzzle!.linkId, first);
  assert.ok(validate(JSON.parse(JSON.stringify(s))));
  s = reducer(s, { type: 'START_TURN', now: T0 });
  assert.equal(restore(s, T0 + 10).clock.status, 'paused');
});
