import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanRounds, roundsDone, roundsText, roundTitle } from './rounds';

test('cleanRounds keeps 0 as endless and clamps custom counts', () => {
  assert.equal(cleanRounds(0), 0);
  assert.equal(cleanRounds(undefined), 0);
  assert.equal(cleanRounds(undefined, 3), 3);
  assert.equal(cleanRounds(250), 99);
  assert.equal(cleanRounds(-4), 1);
  assert.equal(cleanRounds(7.6), 8);
});

test('endless never finishes; a count finishes once played', () => {
  assert.equal(roundsDone(0, 500), false);
  assert.equal(roundsDone(3, 2), false);
  assert.equal(roundsDone(3, 3), true);
  assert.equal(roundTitle(2, 0), 'Round 2');
  assert.equal(roundTitle(2, 5, 'Secret'), 'Secret 2 of 5');
  assert.equal(roundsText(0), 'Endless');
  assert.equal(roundsText(1), '1 round');
});
