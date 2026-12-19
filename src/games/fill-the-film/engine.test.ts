import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  activeList,
  buildLists,
  createInitialState,
  currentIndex,
  hiddenCount,
  lettersOf,
  movieById,
  reducer,
  restore,
  validate,
  type Action,
  type State,
} from './engine';

const T0 = 7_000_000;
const run = (s: State, ...a: Action[]) => a.reduce(reducer, s);
const letters = (id: string) => lettersOf(movieById(id)!.title);
const current = (s: State) => {
  const l = activeList(s);
  return l.entries[currentIndex(l)];
};

function started(names = ['A', 'B'], size: 6 | 8 | 10 = 6, turnSeconds: 0 | 30 | 45 | 60 = 45): State {
  const s = reducer(createInitialState(), { type: 'START_GAME', mode: 'teams', names, size, turnSeconds, seed: 0.25 });
  return reducer(s, { type: 'START_TURN', now: T0 });
}

test('chains: each title starts with the last letter of the one before, nothing shared', () => {
  for (let i = 0; i < 10; i++) {
    const { lists, chained } = buildLists(3, 8, i / 10);
    assert.equal(lists.length, 3);
    const all = lists.flat();
    assert.equal(new Set(all).size, all.length, 'no movie shared between teams');
    if (chained) {
      for (const list of lists) {
        assert.ok(list.length >= 3);
        for (let k = 1; k < list.length; k++) assert.equal(letters(list[k])[0], letters(list[k - 1]).slice(-1));
      }
    }
  }
});

test('the usual setup finds full-length chains', () => {
  const { lists, chained } = buildLists(2, 8, 0.5);
  assert.ok(chained);
  assert.deepEqual(
    lists.map((l) => l.length),
    [8, 8],
  );
});

test('starting reveal: first letter plus one other (only the first for short titles)', () => {
  const s = started();
  for (const e of s.lists.flatMap((l) => l.entries)) {
    assert.equal(e.revealed[0], true);
    const shown = e.revealed.filter(Boolean).length;
    assert.equal(shown, e.revealed.length <= 3 ? 1 : 2);
  }
});

test('right guess scores 10 per hidden letter and keeps the turn with a fresh clock', () => {
  let s = started();
  const e = current(s);
  const expected = Math.max(10, 10 * hiddenCount(e));
  s = reducer(s, { type: 'GUESS', text: movieById(e.movieId)!.title.toLowerCase(), now: T0 + 20_000 });
  assert.equal(s.teams[0].score, expected);
  assert.equal(s.activeTeam, 0);
  assert.equal(s.clock.status, 'running');
  assert.equal(s.clock.endsAt, T0 + 20_000 + 45_000);
  assert.equal(currentIndex(activeList(s)), 1);
});

test('wrong guess is recorded on the movie and passes the turn', () => {
  let s = started();
  s = reducer(s, { type: 'GUESS', text: 'Definitely Wrong', now: T0 });
  assert.equal(s.activeTeam, 1);
  assert.equal(s.clock.status, 'ready');
  assert.deepEqual(s.lists[0].entries[0].wrong, ['Definitely Wrong']);
});

test('ask for a letter: shown first, one blank always stays hidden, Continue passes', () => {
  let s = started();
  const e = current(s);
  const hidden = e.revealed.map((r, i) => (r ? -1 : i)).filter((i) => i >= 0);
  s = reducer(s, { type: 'REVEAL_LETTER', index: hidden[0] });
  assert.deepEqual(s.shown, { kind: 'letter', index: hidden[0] });
  assert.equal(reducer(s, { type: 'GUESS', text: 'x', now: T0 }), s, 'no acting while shown');
  s = reducer(s, { type: 'CONTINUE', now: T0 });
  assert.equal(s.activeTeam, 1);

  // Reveal down to one blank on a single list; the last can't be revealed.
  let solo = reducer(createInitialState(), { type: 'START_GAME', mode: 'solo', names: [], size: 6, turnSeconds: 0, seed: 0.6 });
  solo = reducer(solo, { type: 'START_TURN', now: T0 });
  for (let k = 0; k < 30; k++) {
    const entry = current(solo);
    const i = entry.revealed.findIndex((r) => !r);
    const next = reducer(solo, { type: 'REVEAL_LETTER', index: i });
    if (next === solo) break;
    solo = reducer(next, { type: 'CONTINUE', now: T0 });
  }
  assert.equal(hiddenCount(current(solo)), 1);
  assert.equal(solo.clock.status, 'running', 'solo goes straight back on');
});

test('give up shows the title, scores 0 and opens the next movie', () => {
  let s = run(started(), { type: 'GIVE_UP' });
  assert.equal(s.shown?.kind, 'gaveUp');
  assert.equal(s.lists[0].entries[0].status, 'gaveUp');
  s = reducer(s, { type: 'CONTINUE', now: T0 });
  assert.equal(currentIndex(s.lists[0]), 1);
  assert.equal(s.teams[0].score, 0);
});

test('stale timers are ignored; a real timeout passes the turn', () => {
  let s = started();
  assert.equal(reducer(s, { type: 'TIME_UP', now: T0 + 45_000, clockId: s.clockId - 1 }), s);
  s = reducer(s, { type: 'TIME_UP', now: T0 + 45_000, clockId: s.clockId });
  assert.equal(s.activeTeam, 1);
  assert.equal(s.lastEvent?.type, 'timeout');
});

test('first team to clear its list gets +30; finished teams are skipped; game ends when all done', () => {
  let s = started(['A', 'B'], 6);
  // Team A solves everything in one turn (keeps the turn on each right answer).
  while (!s.lists[0].done) s = reducer(s, { type: 'GUESS', text: movieById(current(s).movieId)!.title, now: T0 });
  const aPoints = s.lists[0].entries.reduce((n, e) => n + e.points, 0);
  assert.equal(s.teams[0].score, aPoints + 30);
  assert.equal(s.firstFinisher, s.teams[0].id);
  assert.equal(s.activeTeam, 1);

  s = reducer(s, { type: 'START_TURN', now: T0 });
  while (s.phase === 'playing') {
    s = reducer(s, { type: 'GUESS', text: movieById(current(s).movieId)!.title, now: T0 });
  }
  assert.equal(s.phase, 'finished');
  const bPoints = s.lists[1].entries.reduce((n, e) => n + e.points, 0);
  assert.equal(s.teams[1].score, bPoints, 'no bonus for the second team');
});

test('save round-trips and validates', () => {
  const r = restore(JSON.parse(JSON.stringify(started())), T0 + 2_000);
  assert.equal(r.clock.status, 'paused');
  assert.ok(validate(r));
});

/** Solve everything for the solo player until the round's list is cleared. */
function clearList(s: State): State {
  const round = s.round;
  for (let k = 0; k < 20 && s.phase === 'playing' && s.round === round; k++) {
    if (s.clock.status === 'ready') s = reducer(s, { type: 'START_TURN', now: T0 });
    s = reducer(s, { type: 'GUESS', text: letters(current(s).movieId), now: T0 + 1 });
  }
  return s;
}

test('rounds: each round deals a fresh list, then the game ends', () => {
  let s = reducer(createInitialState(), { type: 'START_GAME', mode: 'solo', names: [], size: 6, turnSeconds: 45, rounds: 2, seed: 0.25 });
  const first = s.lists[0].entries.map((e) => e.movieId);
  s = clearList(s);
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 2);
  assert.equal(s.lastEvent?.type, 'new-round');
  assert.ok(s.lists[0].entries.every((e) => e.status === 'open' && !first.includes(e.movieId)), 'new movies');
  s = clearList(s);
  assert.equal(s.phase, 'finished');
  assert.equal(s.pastLists?.length, 1);
});
