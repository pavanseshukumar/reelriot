import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createInitialState, currentPoints, puzzleById, reducer, restore, validate, type State } from './engine';

const T0 = 1_000_000;

function startTeams(turnSeconds: 30 | 45 | 60 = 45): State {
  return reducer(createInitialState(), {
    type: 'START_GAME',
    mode: 'teams',
    names: ['Alpha', 'Bravo'],
    turnSeconds,
    seed: 0.1,
  });
}

test('deals a puzzle behind a ready card', () => {
  const s = startTeams();
  assert.equal(s.phase, 'playing');
  assert.equal(s.clock.status, 'ready');
  assert.ok(puzzleById(s.puzzleId));
  assert.equal(s.usedIds.length, 1);
});

test('guesses are ignored before Start', () => {
  const s = startTeams();
  const title = puzzleById(s.puzzleId)!.title;
  assert.equal(reducer(s, { type: 'GUESS', text: title, now: T0 }), s);
});

test('instant correct guess scores 100', () => {
  let s = reducer(startTeams(), { type: 'START_TURN', now: T0 });
  s = reducer(s, { type: 'GUESS', text: puzzleById(s.puzzleId)!.title, now: T0 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.result?.points, 100);
  assert.equal(s.teams[0].score, 100);
  assert.equal(s.lastEvent?.type, 'solved');
});

test('worth slides to 40 and clues cost 20, minimum 10', () => {
  let s = reducer(startTeams(), { type: 'START_TURN', now: T0 });
  assert.equal(currentPoints(s, T0 + 45_000), 40);
  assert.equal(currentPoints(s, T0 + 22_500), 70);
  s = reducer(s, { type: 'BUY_CLUE', clue: 'year' });
  s = reducer(s, { type: 'BUY_CLUE', clue: 'year' }); // already shown: no-op
  assert.equal(s.clues.length, 1);
  assert.equal(currentPoints(s, T0), 80);
  s = reducer(s, { type: 'BUY_CLUE', clue: 'lead' });
  s = reducer(s, { type: 'BUY_CLUE', clue: 'director' });
  assert.equal(currentPoints(s, T0 + 45_000), 10);
});

test('wrong guesses are kept, deduped, newest first', () => {
  let s = reducer(startTeams(), { type: 'START_TURN', now: T0 });
  s = reducer(s, { type: 'GUESS', text: 'Zzzzzz', now: T0 });
  s = reducer(s, { type: 'GUESS', text: 'Qqqqqq', now: T0 });
  s = reducer(s, { type: 'GUESS', text: 'zzzzzz', now: T0 });
  assert.deepEqual(s.wrong, ['zzzzzz', 'Qqqqqq']);
  assert.equal(s.phase, 'playing');
});

test('early TIME_UP is ignored; real one gives the next team a half-time steal', () => {
  let s = reducer(startTeams(45), { type: 'START_TURN', now: T0 });
  s = reducer(s, { type: 'BUY_CLUE', clue: 'year' });
  assert.equal(reducer(s, { type: 'TIME_UP', now: T0 + 44_000 }), s);
  s = reducer(s, { type: 'TIME_UP', now: T0 + 45_000 });
  assert.equal(s.steal, true);
  assert.equal(s.activeTeam, 1);
  assert.equal(s.clock.status, 'ready');
  assert.equal(s.clock.durationMs, 23_000);
  assert.deepEqual(s.clues, []);
  assert.equal(s.lastEvent?.type, 'timeout-steal');

  s = reducer(s, { type: 'START_TURN', now: T0 + 50_000 });
  assert.equal(currentPoints(s, T0 + 50_000), 50);
  assert.equal(currentPoints(s, T0 + 73_000), 20);
  s = reducer(s, { type: 'GUESS', text: puzzleById(s.puzzleId)!.title, now: T0 + 50_000 });
  assert.equal(s.teams[1].score, 50);
  assert.equal(s.result?.steal, true);
});

test('failed steal ends the round unsolved; turn never passes twice', () => {
  let s = reducer(startTeams(30), { type: 'START_TURN', now: T0 });
  s = reducer(s, { type: 'TIME_UP', now: T0 + 30_000 });
  s = reducer(s, { type: 'START_TURN', now: T0 + 31_000 });
  s = reducer(s, { type: 'TIME_UP', now: T0 + 46_000 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.result?.outcome, 'unsolved');
});

test('grace window: a guess 200 ms after the deadline still counts', () => {
  let s = reducer(startTeams(30), { type: 'START_TURN', now: T0 });
  s = reducer(s, { type: 'GUESS', text: puzzleById(s.puzzleId)!.title, now: T0 + 30_200 });
  assert.equal(s.phase, 'roundOver');
  assert.equal(s.result?.points, 40);
});

test('solo: time up ends the round', () => {
  let s = reducer(createInitialState(), { type: 'START_GAME', mode: 'solo', names: [], turnSeconds: 30, seed: 0.5 });
  assert.equal(s.teams.length, 1);
  s = reducer(s, { type: 'START_TURN', now: T0 });
  s = reducer(s, { type: 'TIME_UP', now: T0 + 30_000 });
  assert.equal(s.phase, 'roundOver');
});

test('pause / resume keeps the remaining time', () => {
  let s = reducer(startTeams(30), { type: 'START_TURN', now: T0 });
  s = reducer(s, { type: 'PAUSE', now: T0 + 10_000 });
  assert.equal(s.clock.remainingMs, 20_000);
  s = reducer(s, { type: 'RESUME', now: T0 + 99_000 });
  assert.equal(s.clock.endsAt, T0 + 119_000);
});

test('next round rotates the starting team and never repeats the puzzle', () => {
  let s = reducer(startTeams(), { type: 'GIVE_UP' });
  const first = s.puzzleId;
  s = reducer(s, { type: 'NEXT_ROUND', seed: 0 });
  assert.equal(s.round, 2);
  assert.equal(s.startTeam, 1);
  assert.equal(s.activeTeam, 1);
  assert.notEqual(s.puzzleId, first);
});

test('new game keeps names and used ids, resets scores', () => {
  let s = reducer(startTeams(), { type: 'START_TURN', now: T0 });
  s = reducer(s, { type: 'GUESS', text: puzzleById(s.puzzleId)!.title, now: T0 });
  s = reducer(s, { type: 'END_GAME' });
  assert.equal(s.phase, 'finished');
  const fresh = reducer(s, { type: 'NEW_GAME' });
  assert.equal(fresh.phase, 'setup');
  assert.deepEqual(fresh.teams.map((t) => t.name), ['Alpha', 'Bravo']);
  assert.equal(fresh.teams[0].score, 0);
  assert.deepEqual(fresh.usedIds, s.usedIds);
});

test('restored running game comes back paused and validates', () => {
  const s = reducer(startTeams(30), { type: 'START_TURN', now: T0 });
  const r = restore(JSON.parse(JSON.stringify(s)), T0 + 5_000);
  assert.equal(r.clock.status, 'paused');
  assert.equal(r.clock.remainingMs, 25_000);
  assert.ok(validate(r));
  assert.equal(validate({ ...r, version: 99 }), false);
});
