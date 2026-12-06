import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ALPHABET,
  activeTeamIndex,
  createInitialState,
  lettersIn,
  matchesTitle,
  movieGivesItAway,
  reducer,
  restore,
  songById,
  songCount,
  validate,
  worth,
  type Action,
  type State,
} from './engine';

const T0 = 6_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);
const song = (s: State) => songById(s.songId)!;
const call = (letter: string, now = T0): Action => ({ type: 'CALL', letter, now });

function started(mode: 'teams' | 'solo' = 'teams', seed = 0.2): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode, names: ['A', 'B'], rounds: 2, seed });
  return reducer(s, { type: 'START_TURN', now: T0 });
}
const hits = (s: State) => [...lettersIn(song(s).title)];
const misses = (s: State) => ALPHABET.filter((l) => !lettersIn(song(s).title).has(l));

test('the curated song list is loaded', () => {
  assert.ok(songCount > 100);
});

test('title match ignores case, punctuation and spaces, and accepts aliases', () => {
  const s = { id: 'x', title: "Nee Dookudu", movie: 'Dookudu', year: 2011, composer: 'Thaman S', aliases: ['Dookudu Song'] };
  assert.ok(matchesTitle(s, 'nee  dookudu!'));
  assert.ok(matchesTitle(s, 'DOOKUDU SONG'));
  assert.ok(!matchesTitle(s, 'Nee Dookud'));
  assert.ok(movieGivesItAway(s));
  assert.ok(!movieGivesItAway({ ...s, title: 'Poovai Poovai', movie: 'Dookudu' }));
});

test('a hit keeps lives; every call costs 10 off the worth', () => {
  let s = started();
  s = reducer(s, call(hits(s)[0]));
  assert.equal(s.lives, 3);
  assert.equal(worth(s), 90);
  assert.equal(reducer(s, call(hits(s)[0])), s, 'calling twice does nothing');
});

test('three misses open the last chance: letters lock, one title guess decides', () => {
  let s = started();
  const [a, b, c, d] = misses(s);
  s = run(s, call(a), call(b));
  assert.equal(s.lives, 1);
  s = reducer(s, call(c));
  assert.equal(s.lives, 0);
  assert.ok(s.lastChance);
  assert.equal(reducer(s, call(d)), s, 'letters locked');
  const failed = reducer(s, { type: 'GUESS_TITLE', text: 'definitely wrong', now: T0 });
  assert.equal(failed.phase, 'roundOver');
  assert.equal(failed.result?.points, 0);
  const won = reducer(s, { type: 'GUESS_TITLE', text: song(s).title, now: T0 });
  assert.equal(won.result?.points, 70);
});

test('uncovering every letter solves it at the current worth', () => {
  let s = started();
  for (const l of hits(s)) s = reducer(s, call(l));
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.result?.how, 'letters');
  assert.equal(s.result?.points, Math.max(10, 100 - 10 * hits(s).length));
});

test('15 s idle costs a life; stale timers are ignored', () => {
  let s = started();
  assert.equal(reducer(s, { type: 'TIME_UP', now: T0 + 15_000, clockId: s.clockId - 1 }), s);
  s = reducer(s, { type: 'TIME_UP', now: T0 + 15_000, clockId: s.clockId });
  assert.equal(s.lives, 2);
  assert.equal(s.clock.endsAt, T0 + 15_000 + 15_000, 'a fresh 15 s');
});

test('pattern B: each team gets its own song, then the game ends', () => {
  let s = started();
  const order: number[] = [];
  for (let i = 0; i < 4; i++) {
    order.push(activeTeamIndex(s));
    s = run(s, { type: 'REVEAL' }, { type: 'NEXT', seed: i / 4 });
    if (s.phase === 'playing') s = reducer(s, { type: 'START_TURN', now: T0 });
  }
  assert.deepEqual(order, [0, 1, 0, 1]);
  assert.equal(s.phase, 'finished');
  assert.equal(new Set(s.history.map((h) => h.songId)).size, 4);
});

test('save round-trips and validates', () => {
  const r = restore(JSON.parse(JSON.stringify(started())), T0 + 1_000);
  assert.equal(r.clock.status, 'paused');
  assert.ok(validate(r));
});
