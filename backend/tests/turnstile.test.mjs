import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { TurnstileError, verifyTurnstile } from '../dist/src/services/turnstile.js';

const originalEnv = {
  SMOKE_TEST_MODE: process.env.SMOKE_TEST_MODE,
  SMOKE_TEST_TOKEN: process.env.SMOKE_TEST_TOKEN,
  TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
};
const originalFetch = globalThis.fetch;

const restoreEnv = (name, value) => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};

beforeEach(() => {
  process.env.SMOKE_TEST_MODE = 'true';
  process.env.SMOKE_TEST_TOKEN = 'smoke-only-token';
  delete process.env.TURNSTILE_SECRET_KEY;
  globalThis.fetch = async () => {
    throw new Error('siteverify must not be called by smoke-mode unit tests');
  };
});

afterEach(() => {
  for (const [name, value] of Object.entries(originalEnv)) restoreEnv(name, value);
  globalThis.fetch = originalFetch;
});

const assertRejected = async (token, remoteip) =>
  assert.rejects(
    verifyTurnstile(token, remoteip),
    (error) =>
      error instanceof TurnstileError &&
      error.code === 'TURNSTILE_FAILED' &&
      error.message === 'Turnstile verification failed',
  );

test('smoke token is accepted from loopback addresses', async () => {
  for (const remoteip of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    await assert.doesNotReject(verifyTurnstile('smoke-only-token', remoteip), remoteip);
  }
});

test('smoke token is rejected from a non-loopback address', async () => {
  await assertRejected('smoke-only-token', '203.0.113.10');
});

test('smoke token is rejected when smoke mode is disabled', async () => {
  process.env.SMOKE_TEST_MODE = 'false';
  await assertRejected('smoke-only-token', '127.0.0.1');
});

test('missing smoke token is rejected from loopback', async () => {
  await assertRejected(undefined, '127.0.0.1');
});

test('a different token is rejected from loopback', async () => {
  await assertRejected('not-the-smoke-token', '127.0.0.1');
});
