import assert from 'node:assert/strict';
import { test } from 'node:test';

import { activeTeamIndex, createInitialState, reducer, restore, titleById, titleCount, validate, worth, type Action, type State } from './engine';

const T0 = 5_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode: 'teams', names: ['A', 'B'], rounds: 3, turnSeconds: 20, seed: 0.3 });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('the translated titles are loaded, and each differs from its title', () => {
  assert.ok(titleCount > 50, `titles: ${titleCount}`);
  const s = started();
  const t = titleById(s.itemId)!;
  assert.ok(t.translation && t.translation.toLowerCase() !== t.title.toLowerCase());
});

test('clues cost 20; reveal then judge scores and passes to the next team', () => {
  let s = started();
  const clue = (['year', 'lead', 'director', 'music'] as const).find((k) => titleById(s.itemId)?.[k] != null)!;
  s = reducer(s, { type: 'BUY_CLUE', clue });
  assert.equal(worth(s), 80);
  assert.equal(reducer(s, { type: 'JUDGE', correct: true, seed: 0.5 }), s, 'judge only after the reveal');
  s = run(s, { type: 'REVEAL' }, { type: 'JUDGE', correct: true, seed: 0.5 });
  assert.equal(s.teams[0].score, 80);
  assert.equal(activeTeamIndex(s), 1);
  assert.equal(s.clock.status, 'ready');
  assert.equal(s.clues.length, 0);
});

test('time up reveals for judging; a miss scores 0', () => {
  let s = started();
  s = reducer(s, { type: 'TIME_UP', now: T0 + 20_000 });
  assert.ok(s.revealed);
  s = reducer(s, { type: 'JUDGE', correct: false, seed: 0.5 });
  assert.equal(s.teams[0].score, 0);
  assert.equal(s.history[0].correct, false);
});

test('the game ends after every team has played every round', () => {
  let s = started();
  for (let i = 0; i < 6; i++) {
    s = run(s, { type: 'START_TURN', now: T0 }, { type: 'REVEAL' }, { type: 'JUDGE', correct: i % 2 === 0, seed: i / 6 });
  }
  assert.equal(s.phase, 'finished');
  assert.equal(new Set(s.history.map((h) => h.itemId)).size, 6);
});

test('save round-trips', () => {
  const r = restore(JSON.parse(JSON.stringify(started())), T0 + 1000);
  assert.ok(validate(r));
});
