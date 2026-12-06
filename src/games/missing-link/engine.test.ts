import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  candidateCount,
  commonPeople,
  createInitialState,
  currentPoints,
  filmById,
  makePuzzle,
  matchLink,
  nameForms,
  personName,
  reducer,
  restore,
  validate,
  type Action,
  type State,
} from './engine';

const T0 = 7_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(seed = 0.4): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode: 'teams', names: ['A', 'B'], turnSeconds: 45, seed });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('there are plenty of links to play', () => {
  assert.ok(candidateCount > 60, `links: ${candidateCount}`);
});

test('name forms drop initials and keep long surnames', () => {
  assert.ok(nameForms('S. S. Rajamouli').includes('Rajamouli'));
  assert.ok(nameForms('M. M. Keeravani').includes('Keeravani'));
  assert.ok(nameForms('Mahesh Babu').includes('Mahesh'));
  assert.ok(!nameForms('Allu Arjun').includes('Arjun'), 'short surnames need the full name');
});

test('every dealt puzzle: three different films, the link credited on all three', () => {
  for (const seed of [0.05, 0.2, 0.45, 0.7, 0.95]) {
    const s = started(seed);
    const p = s.puzzle!;
    assert.equal(new Set(p.films).size, 3);
    assert.ok(p.films.every((id) => filmById(id)));
    assert.ok(commonPeople(p.films).includes(p.person));
    assert.equal(matchLink(p, personName(p.person)), p.person);
  }
});

test('a wrong name is listed; the right one scores, less per hint', () => {
  let s = started();
  s = reducer(s, { type: 'GUESS', text: 'Nobody Atall', now: T0 + 1000 });
  assert.equal(s.wrong.length, 1);
  assert.equal(reducer(s, { type: 'HINT', hint: 'initials' }), s, 'the kind of link comes first');
  s = run(s, { type: 'HINT', hint: 'role' }, { type: 'HINT', hint: 'initials' });
  assert.equal(currentPoints(s), 50);
  s = reducer(s, { type: 'GUESS', text: personName(s.puzzle!.person), now: T0 + 2000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score, 50);
});

test('time up: half-points steal; save round-trips', () => {
  let s = started();
  s = reducer(s, { type: 'TIME_UP', now: T0 + 45_000 });
  assert.ok(s.steal);
  assert.equal(currentPoints(s), 50);
  const r = restore(JSON.parse(JSON.stringify(s)), T0 + 50_000);
  assert.ok(validate(r));
});

test('makePuzzle is stable for a seed', () => {
  const s = started();
  const id = s.puzzle!.linkId;
  assert.deepEqual(makePuzzle(id, 0.123), makePuzzle(id, 0.123));
});
