import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { quotaDecision, recordUploadBytes } from '../dist/src/services/upload-quota.js';

const originalCap = process.env.UPLOAD_DAILY_CAP_MB;
const originalBudget = process.env.DISK_BUDGET_MB;
after(() => {
  if (originalCap === undefined) delete process.env.UPLOAD_DAILY_CAP_MB;
  else process.env.UPLOAD_DAILY_CAP_MB = originalCap;
  if (originalBudget === undefined) delete process.env.DISK_BUDGET_MB;
  else process.env.DISK_BUDGET_MB = originalBudget;
});

test('daily quota counter increments and alerts once at 70 percent', () => {
  process.env.UPLOAD_DAILY_CAP_MB = '100';
  process.env.DISK_BUDGET_MB = '2';
  const threshold = Math.floor(2 * 1024 * 1024 * 0.7);

  assert.equal(quotaDecision(0, threshold - 1, false).shouldAlert, false);
  const crossed = quotaDecision(0, threshold + 1, false);
  assert.equal(crossed.shouldAlert, true);
  const repeated = quotaDecision(threshold + 1, 1, true);
  assert.equal(repeated.shouldAlert, false);
  assert.equal(repeated.total, threshold + 2);
  assert.equal(quotaDecision(0, 101 * 1024 * 1024, false).exceeded, true);
});

test('recordUploadBytes writes the incremented counter', async () => {
  process.env.UPLOAD_DAILY_CAP_MB = '100';
  process.env.DISK_BUDGET_MB = '100';
  const writes = [];
  const trx = (table) => {
    assert.equal(table, 'upload_quotas');
    return {
      where: () => ({
        forUpdate: () => ({
          first: async () => ({ bytes: 1000, alerted: false }),
        }),
      }),
      insert: (values) => ({
        onConflict: (column) => ({
          merge: async (update) => {
            writes.push({ column, update, values });
            return [];
          },
        }),
      }),
    };
  };

  const decision = await recordUploadBytes(trx, 500);
  assert.equal(decision.total, 1500);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].values.bytes, 1500);
  assert.equal(writes[0].update.bytes, 1500);
});
