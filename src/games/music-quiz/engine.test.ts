import assert from 'node:assert/strict';
import { test } from 'node:test';

import { filmSongs } from '../../data';
import { mulberry32 } from '../../lib/random';
import {
  activeTeamIndex,
  answerOf,
  buildOptions,
  createInitialState,
  currentWorth,
  poolSize,
  reducer,
  restore,
  roundOf,
  validate,
  type Action,
  type Kind,
  type State,
} from './engine';

const T0 = 4_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);

function started(kind: Kind, mode: 'teams' | 'solo' = 'teams'): State {
  const s = reducer(createInitialState(kind), { type: 'START_GAME', mode, names: ['A', 'B'], rounds: 3, turnSeconds: 20, seed: 0.4 });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));

test('both quizzes have songs', () => {
  assert.ok(poolSize('director') > 20);
  assert.ok(poolSize('singer') > 20);
});

test('options: four distinct, the answer included, no wrong option sharing a word with the answer', () => {
  for (const kind of ['director', 'singer'] as const) {
    const rand = mulberry32(7);
    let built = 0;
    for (const song of filmSongs.slice(0, 80)) {
      const o = buildOptions(song, kind, rand);
      if (!o) continue;
      built++;
      assert.equal(o.options.length, 4);
      assert.equal(new Set(o.options).size, 4);
      assert.ok(o.options.includes(o.answer));
      assert.equal(o.answer, answerOf(song, kind));
      const aw = words(o.answer);
      for (const w of o.options.filter((x) => x !== o.answer)) assert.ok(![...words(w)].some((x) => aw.has(x)), `${w} vs ${o.answer}`);
    }
    assert.ok(built > 20, kind);
  }
});

test('the singer answer is never the composer', () => {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(.)\1+/g, '$1');
  for (const song of filmSongs) {
    const a = answerOf(song, 'singer');
    if (a) assert.notEqual(key(a), key(song.composer), song.title);
  }
});

test('worth slides 100 → 50 in steps of 5', () => {
  const s = started('director');
  assert.equal(currentWorth(s, T0), 100);
  assert.equal(currentWorth(s, T0 + 10_000), 75);
  assert.equal(currentWorth(s, T0 + 20_000), 50);
});

test('one pick: right scores the worth at that moment, wrong scores 0', () => {
  let s = started('singer');
  s = reducer(s, { type: 'PICK', option: s.answer, now: T0 + 4_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.teams[0].score, 90);
  assert.equal(reducer(s, { type: 'PICK', option: s.answer, now: T0 + 5_000 }), s, 'no second pick');

  let w = started('director');
  w = reducer(w, { type: 'PICK', option: w.options.find((o) => o !== w.answer)!, now: T0 + 1_000 });
  assert.equal(w.teams[0].score, 0);
  assert.equal(w.result?.correct, false);
});

test('pattern B: teams alternate, game ends after rounds × teams turns', () => {
  let s = started('director');
  const seen: number[] = [];
  for (let i = 0; i < 6; i++) {
    seen.push(activeTeamIndex(s));
    assert.equal(roundOf(s), Math.floor(i / 2) + 1);
    s = run(s, { type: 'TIME_UP', now: T0 + 30_000 }, { type: 'NEXT', seed: i / 6 });
    if (s.phase === 'playing') s = reducer(s, { type: 'START_TURN', now: T0 });
  }
  assert.deepEqual(seen, [0, 1, 0, 1, 0, 1]);
  assert.equal(s.phase, 'finished');
  assert.equal(s.history.length, 6);
  assert.equal(new Set(s.history.map((h) => h.songId)).size, 6, 'no repeats');
});

test('save round-trips and validates', () => {
  const r = restore(JSON.parse(JSON.stringify(started('singer'))), T0 + 1_000);
  assert.equal(r.clock.status, 'paused');
  assert.ok(validate(r));
});
