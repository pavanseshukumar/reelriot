import assert from 'node:assert/strict';
import { test } from 'node:test';

import { drawWithoutRepeat, mulberry32, shuffleChanged } from './random';
import { inkOn, makeTeams, ranked } from './teams';
import { isGuessCorrect } from './title-match';

test('title matcher accepts spellings, aliases and colon heads', () => {
  const baahubali = { title: 'Baahubali: The Beginning', aliases: ['Bahubali'] };
  assert.ok(isGuessCorrect(baahubali, 'Baahubali'));
  assert.ok(isGuessCorrect(baahubali, 'bahubali'));
  assert.ok(isGuessCorrect(baahubali, 'baahubali the begining'));
  assert.ok(isGuessCorrect({ title: 'Geethanjali' }, 'Geetanjali'));
  assert.ok(isGuessCorrect({ title: 'Siva' }, 'Shiva'));
  assert.ok(isGuessCorrect({ title: 'RRR' }, 'r r r'));
  assert.equal(isGuessCorrect({ title: 'Eega' }, 'Okkadu'), false);
  assert.equal(isGuessCorrect({ title: 'Arya' }, 'Arya 2'), false);
  assert.equal(isGuessCorrect({ title: 'Eega' }, 'e'), false);
});

test('drawWithoutRepeat recycles without repeating the current item', () => {
  const all = ['a', 'b', 'c'];
  const r = drawWithoutRepeat(all, all, 0, 'a');
  assert.equal(r.recycled, true);
  assert.notEqual(r.id, 'a');
  assert.deepEqual(r.usedIds, [r.id]);
  const s = drawWithoutRepeat(all, ['a', 'b'], 0.9);
  assert.equal(s.id, 'c');
});

test('shuffleChanged never returns the original order', () => {
  const rand = mulberry32(1);
  for (let i = 0; i < 200; i++) {
    const out = shuffleChanged(['A', 'B'], rand);
    assert.deepEqual(out, ['B', 'A']);
  }
});

test('teams: ink contrast, defaults and stable ranking', () => {
  assert.equal(inkOn('#f59e0b'), '#16120a');
  assert.equal(inkOn('#8b5cf6'), '#ffffff');
  const teams = makeTeams('teams', ['', 'Bravo', 'Charlie']);
  assert.equal(teams[0].name, 'Biryani Bandits');
  assert.equal(teams.length, 3);
  assert.deepEqual(ranked(teams).map((t) => t.id), ['t1', 't2', 't3']);
});
