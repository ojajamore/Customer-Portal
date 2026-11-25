import assert from 'node:assert/strict';
import test from 'node:test';

import { redactedLogger } from '../dist/src/middlewares/redacted-logger.js';

const queryMarker = 'QUERY_MARKER_DO_NOT_LOG';
const forwardedFor = '203.0.113.77';

const context = () => ({
  method: 'POST',
  path: '/api/public/submissions',
  url: `/api/public/submissions?note=${queryMarker}`,
  status: 201,
  ip: '198.51.100.24',
  ips: [forwardedFor],
  headers: {
    'x-forwarded-for': forwardedFor,
    cookie: 'COOKIE_MARKER_DO_NOT_LOG=1',
  },
  request: {
    body: { comment: 'BODY_MARKER_DO_NOT_LOG' },
    headers: { authorization: 'TOKEN_MARKER_DO_NOT_LOG' },
  },
  get(name) {
    return this.headers[String(name).toLowerCase()];
  },
});

test('redacted logger emits only method, path, duration and status', async () => {
  const lines = [];
  const handler = redactedLogger((line) => lines.push(line));

  await handler(context(), async () => {});

  assert.equal(lines.length, 1);
  assert.match(lines[0], /^POST \/api\/public\/submissions \(\d+ ms\) 201$/);
});

test('query marker and forwarded IP never reach the log sink', async () => {
  const lines = [];
  const handler = redactedLogger((line) => lines.push(line));

  await handler(context(), async () => {});

  const output = lines.join('\n');
  for (const secret of [
    queryMarker,
    '?',
    forwardedFor,
    '198.51.100.24',
    'COOKIE_MARKER_DO_NOT_LOG',
    'BODY_MARKER_DO_NOT_LOG',
    'TOKEN_MARKER_DO_NOT_LOG',
  ]) {
    assert.ok(!output.includes(secret), `leaked ${secret}: ${output}`);
  }
});
