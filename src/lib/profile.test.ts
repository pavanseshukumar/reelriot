import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanName, initialOf, isName, NAME_MAX } from './profile';

test('names are trimmed, single-spaced and capped', () => {
  assert.equal(cleanName('  Pavan   Kumar  '), 'Pavan Kumar');
  assert.equal(cleanName('x'.repeat(40)).length, NAME_MAX);
  assert.equal(cleanName('Biryani Bandits Forever And Ever'), 'Biryani Bandits Fore');
  assert.ok(isName(' a '));
  assert.ok(!isName('   '));
});

test('the avatar letter is the first letter or digit', () => {
  assert.equal(initialOf('pavan'), 'P');
  assert.equal(initialOf('  _9lives'), '9');
  assert.equal(initialOf('శ్రీ'), 'శ');
  assert.equal(initialOf(''), '?');
  assert.equal(initialOf(null), '?');
});
