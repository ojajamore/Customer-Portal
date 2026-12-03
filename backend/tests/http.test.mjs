import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const base = process.env.TEST_HTTP_URL;
const stubbed = process.env.TEST_TURNSTILE_STUB === '1';
const category = process.env.TEST_CATEGORY_ID || '00000000-0000-4000-8000-000000000001';

const postSubmission = async (payload) => {
  const form = new FormData();
  form.set('data', JSON.stringify(payload));
  form.set('turnstileToken', 'test');
  form.set('src', 'aisle');
  const response = await fetch(`${base}/api/public/submissions`, {
    method: 'POST',
    body: form,
  });
  return { status: response.status, body: await response.json() };
};

const submission = () => ({
  clientRequestId: randomUUID(),
  type: 'missing_product',
  productName: 'Concurrency Product',
  category,
  formType: 'missing_product',
  submittedAt: new Date().toISOString(),
  storeLocation: 'Test store',
  fieldValues: {
    storeLocation: 'Test store',
    productName: 'Concurrency Product',
    category,
  },
});

test('idempotent retry and 20 concurrent reference uniqueness', { skip: !base || !stubbed }, async () => {
  const payload = submission();
  const first = await postSubmission(payload);
  assert.equal(first.status, 201);
  const replay = await postSubmission(payload);
  assert.equal(replay.status, 201);
  assert.equal(replay.body.reference, first.body.reference);
  assert.equal(replay.body.createdAt, first.body.createdAt);

  const results = await Promise.all(Array.from({ length: 20 }, () => postSubmission(submission())));
  assert.ok(results.every((result) => result.status === 201));
  const references = results.map((result) => result.body.reference);
  assert.equal(new Set(references).size, 20);
});

test('anonymous content access and manager access are denied', { skip: !base }, async () => {
  for (const [method, path] of [
    ['GET', '/api/submissions'],
    ['GET', '/api/status-histories'],
    ['GET', '/api/submission-images'],
    ['PATCH', '/api/submissions/test'],
    ['DELETE', '/api/submissions/test'],
    ['GET', '/api/manage/images/test/file'],
    ['DELETE', '/api/manage/images/test'],
  ]) {
    const response = await fetch(`${base}${path}`, { method });
    assert.ok([403, 404, 405].includes(response.status), `${method} ${path}: ${response.status}`);
  }

  const response = await fetch(`${base}/api/manage/submissions`);
  assert.equal(response.status, 403);

  const analytics = await fetch(`${base}/api/manage/analytics/overview`);
  assert.equal(analytics.status, 403);

  const products = await fetch(`${base}/api/manage/analytics/products`);
  assert.equal(products.status, 403);

  const feedback = await fetch(`${base}/api/manage/analytics/feedback`);
  assert.equal(feedback.status, 403);

  const report = await fetch(`${base}/api/manage/reports/export`);
  assert.equal(report.status, 403);

  const categorySettings = await fetch(`${base}/api/manage/category-settings`);
  assert.equal(categorySettings.status, 403);

  const categoryUpdate = await fetch(`${base}/api/manage/category-settings/test`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: false }),
  });
  assert.equal(categoryUpdate.status, 403);

  const categoryCreate = await fetch(`${base}/api/manage/categories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Unauthorised' }),
  });
  assert.equal(categoryCreate.status, 403);

  const categoryDelete = await fetch(`${base}/api/manage/category-settings/test`, {
    method: 'DELETE',
  });
  assert.equal(categoryDelete.status, 403);

  const auditLog = await fetch(`${base}/api/manage/audit-log`);
  assert.equal(auditLog.status, 403);

  const queue = await fetch(`${base}/api/manage/match-suggestions`);
  assert.equal(queue.status, 403);

  const confirm = await fetch(`${base}/api/manage/match-suggestions/test/confirm`, {
    method: 'POST',
  });
  assert.equal(confirm.status, 403);

  const reject = await fetch(`${base}/api/manage/match-suggestions/test/reject`, {
    method: 'POST',
  });
  assert.equal(reject.status, 403);

  const createGroup = await fetch(`${base}/api/manage/match-suggestions/test/create-group`, {
    method: 'POST',
  });
  assert.equal(createGroup.status, 403);

  const stream = await fetch(`${base}/api/manage/images/test/file`);
  assert.equal(stream.status, 403);
  const body = await stream.text();
  assert.doesNotMatch(body, /RIFF|WEBP|image\/webp/);
});

test('spoofed client MIME and filename do not accept a non-image', { skip: !base || !stubbed }, async () => {
  const form = new FormData();
  form.set('data', JSON.stringify(submission()));
  form.set('turnstileToken', 'test');
  form.set('src', 'aisle');
  form.set('files', new Blob([Buffer.from('not an image')], { type: 'image/png' }), 'evil.png');

  const response = await fetch(`${base}/api/public/submissions`, { method: 'POST', body: form });
  assert.equal(response.status, 415);
  assert.equal((await response.json()).error.code, 'UNSUPPORTED_IMAGE_TYPE');
});
