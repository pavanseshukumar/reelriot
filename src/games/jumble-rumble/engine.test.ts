import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createInitialState,
  currentPoints,
  letters,
  poolSize,
  reducer,
  restore,
  trayTiles,
  validate,
  type Action,
  type State,
} from './engine';

const T0 = 5_000_000;
const run = (s: State, ...actions: Action[]) => actions.reduce(reducer, s);

function started(turnSeconds: 30 | 45 | 60 | 90 = 45, mode: 'teams' | 'solo' = 'teams'): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode, names: ['A', 'B', 'C'], turnSeconds, seed: 0.42 });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

const typeAnswer = (s: State) => letters(s.answer).split('').reduce((acc, ch) => reducer(acc, { type: 'TYPE', ch }), s);

test('pool comes from the Wikidata snapshot', () => {
  assert.ok(poolSize() > 300, `pool has ${poolSize()} movies`);
});

test('deal: tiles are the answer letters, never already in order', () => {
  for (let i = 0; i < 30; i++) {
    const s = reducer(createInitialState(), { type: 'START_GAME', mode: 'solo', names: [], turnSeconds: 45, seed: i / 30 });
    const tiles = s.tiles.map((t) => t.ch).join('');
    assert.equal([...tiles].sort().join(''), [...letters(s.answer)].sort().join(''));
    if (new Set(letters(s.answer)).size > 1) assert.notEqual(tiles, letters(s.answer));
    assert.equal(s.slots.length, letters(s.answer).length);
  }
});

test('typing the answer and submitting scores base + seconds left', () => {
  let s = typeAnswer(started(45));
  assert.equal(trayTiles(s).length, 0);
  s = reducer(s, { type: 'SUBMIT', now: T0 + 5_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.result?.points, 100 + 40);
  assert.equal(s.teams[0].score, 140);
});

test('submit only works when every slot is full', () => {
  const s = reducer(started(), { type: 'TYPE', ch: letters(started().answer)[0] });
  assert.equal(reducer(s, { type: 'SUBMIT', now: T0 }), s);
});

test('backspace, remove and clear free tiles; locked slots stay', () => {
  let s = typeAnswer(started());
  s = reducer(s, { type: 'BACKSPACE' });
  assert.equal(s.slots.at(-1), null);
  s = reducer(s, { type: 'REMOVE', slot: 0 });
  assert.equal(s.slots[0], null);
  s = run(s, { type: 'CLEAR' }, { type: 'REVEAL_LETTER' });
  assert.equal(s.locked[0], true);
  s = run(s, { type: 'CLEAR' }, { type: 'REMOVE', slot: 0 });
  assert.notEqual(s.slots[0], null);
});

test('reveal letter borrows the right tile and costs a hint', () => {
  let s = started();
  // Fill every slot with whatever is first in the tray (likely wrong order).
  for (let i = 0; i < s.slots.length; i++) s = reducer(s, { type: 'PLACE', tileId: trayTiles(s)[0].id });
  s = reducer(s, { type: 'REVEAL_LETTER' });
  const ch = s.tiles.find((t) => t.id === s.slots[0])!.ch;
  assert.equal(ch, letters(s.answer)[0]);
  assert.equal(s.hints, 1);
  assert.equal(new Set(s.slots.filter((x) => x != null)).size, s.slots.filter((x) => x != null).length, 'no tile used twice');
});

test('hints cap at 4, base bottoms out at 20, reveal leaves 2 letters', () => {
  let s = started();
  for (let i = 0; i < 10; i++) s = reducer(s, { type: 'REVEAL_LETTER' });
  const n = letters(s.answer).length;
  assert.equal(s.hints, Math.min(4, Math.max(0, n - 2)));
  assert.ok(s.locked.filter((l) => !l).length >= 2);
});

test('wrong submit gives the next team a half-time steal on a clean board', () => {
  let s = started(45);
  s = reducer(s, { type: 'REVEAL_LETTER' });
  // Fill with a wrong arrangement: reverse-sorted tray order.
  while (s.slots.some((x) => x == null)) s = reducer(s, { type: 'PLACE', tileId: trayTiles(s).at(-1)!.id });
  const typed = s.slots.map((id) => s.tiles.find((t) => t.id === id)!.ch).join('');
  if (typed === letters(s.answer)) return; // vanishingly unlikely; nothing to test
  s = reducer(s, { type: 'SUBMIT', now: T0 + 1_000 });
  assert.equal(s.lastEvent?.type, 'wrong-steal');
  assert.equal(s.steal, true);
  assert.equal(s.activeTeam, 1);
  assert.equal(s.hints, 0);
  assert.ok(s.slots.every((x) => x == null) && s.locked.every((l) => !l));
  assert.equal(s.clock.durationMs, 23_000);

  s = typeAnswer(reducer(s, { type: 'START_TURN', now: T0 + 2_000 }));
  // Instant steal answer: (100 + full 45 s bonus) / 2, rounded.
  assert.equal(currentPoints(s, T0 + 2_000), 73);
  s = reducer(s, { type: 'SUBMIT', now: T0 + 2_000 });
  assert.equal(s.teams[1].score, 73);
});

test('failed steal ends the round; solo time up ends it at once', () => {
  let s = run(started(30), { type: 'TIME_UP', now: T0 + 30_000 }, { type: 'START_TURN', now: T0 + 31_000 });
  s = reducer(s, { type: 'TIME_UP', now: T0 + 46_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.result?.outcome, 'unsolved');

  const solo = reducer(started(30, 'solo'), { type: 'TIME_UP', now: T0 + 30_000 });
  assert.equal(solo.phase, 'roundOver');
});

test('next round rotates the starter; save round-trips', () => {
  let s = reducer(started(), { type: 'GIVE_UP' });
  s = reducer(s, { type: 'NEXT_ROUND', seed: 0.9 });
  assert.equal(s.startTeam, 1);
  const r = restore(JSON.parse(JSON.stringify(reducer(s, { type: 'START_TURN', now: T0 }))), T0 + 1_000);
  assert.equal(r.clock.status, 'paused');
  assert.ok(validate(r));
});
