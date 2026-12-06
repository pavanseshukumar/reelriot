import assert from 'node:assert/strict';
import { test } from 'node:test';

import { authErrorMessage, cleanCode, DEMO_CODE, demoUser, isCode, isEmail, maskEmail, normalizeEmail } from './auth';

test('demo accounts are keyed by the email and the demo code is a valid code', () => {
  const at = new Date('2026-12-06T10:00:00Z');
  const user = demoUser(' Player@Example.com ', at);
  assert.equal(user.email, 'player@example.com');
  assert.equal(user.id, demoUser('player@example.com', at).id);
  assert.equal(user.createdAt, '2026-12-06T10:00:00.000Z');
  assert.equal(user.username, null);
  assert.ok(isCode(DEMO_CODE));
});

test('emails are trimmed, lower-cased and lightly checked', () => {
  assert.equal(normalizeEmail('  Player@Example.COM '), 'player@example.com');
  assert.ok(isEmail('a.b+party@mail.co.in'));
  assert.ok(isEmail(' Name@Example.com '));
  for (const bad of ['', 'name', 'name@', '@example.com', 'name@example', 'na me@example.com']) {
    assert.ok(!isEmail(bad), bad);
  }
});

test('codes keep digits only, so pasted codes with spaces or dashes work', () => {
  assert.equal(cleanCode('123 456'), '123456');
  assert.equal(cleanCode('12-34-56'), '123456');
  assert.equal(cleanCode('12345678901234'), '1234567890', 'capped at 10 digits');
  assert.ok(!isCode('12345'));
  assert.ok(isCode('123456'));
  assert.ok(isCode('12345678'));
});

test('emails are masked but recognisable', () => {
  assert.equal(maskEmail('player@example.com'), 'pl•••@example.com');
  assert.equal(maskEmail('ab@x.io'), 'ab•@x.io');
  assert.equal(maskEmail('not-an-email'), 'not-an-email');
});

test('auth errors become short, specific messages', () => {
  assert.match(authErrorMessage({ status: 429, message: 'Email rate limit exceeded' }, 'send'), /Wait a minute/);
  assert.match(
    authErrorMessage({ code: 'otp_expired', message: 'Token has expired or is invalid' }, 'verify'),
    /expired/,
  );
  assert.match(authErrorMessage({ message: 'Invalid token' }, 'verify'), /didn't work/);
  assert.match(
    authErrorMessage({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' }, 'send'),
    /No connection/,
  );
  assert.match(authErrorMessage({ message: 'Signups not allowed for otp' }, 'send'), /aren't open/);
  assert.match(authErrorMessage(null, 'send'), /Couldn't send/);
});
