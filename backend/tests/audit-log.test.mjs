import assert from 'node:assert/strict';
import test from 'node:test';
import auditLogModule from '../dist/src/api/audit-log/controllers/audit-log.js';

const auditLogController = auditLogModule.default;

const UID = 'api::audit-log.audit-log';

test('audit log list returns manager audit rows with actor derived from summary', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  const rows = [
    {
      documentId: 'a1',
      action: 'report.export',
      entityType: 'api::submission.submission',
      entityId: 'reports-export',
      summary: 'Exported 3 rows (manager@example.com)',
      createdAt: '2026-11-24T10:00:00.000Z',
    },
  ];
  globalThis.strapi = {
    documents(uid) {
      assert.equal(uid, UID);
      return {
        async findMany(args) {
          calls.push(['findMany', args]);
          return rows;
        },
        async count(args) {
          calls.push(['count', args]);
          return 1;
        },
      };
    },
  };

  try {
    const ctx = { query: {} };
    await auditLogController.manageList(ctx);
    assert.equal(ctx.body.meta.total, 1);
    assert.equal(ctx.body.meta.limit, 200);
    assert.deepEqual(ctx.body.data[0], {
      id: 'a1',
      action: 'report.export',
      entityType: 'api::submission.submission',
      entityId: 'reports-export',
      summary: 'Exported 3 rows (manager@example.com)',
      createdAt: '2026-11-24T10:00:00.000Z',
      actorLabel: 'manager@example.com',
    });
  } finally {
    globalThis.strapi = previous;
  }
});

test('audit log list applies filters and rejects invalid date ranges', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  globalThis.strapi = {
    documents() {
      return {
        async findMany(args) {
          calls.push(['findMany', args]);
          return [];
        },
        async count(args) {
          calls.push(['count', args]);
          return 0;
        },
      };
    },
  };

  try {
    const ctx = {
      query: {
        actor: 'manager@example.com',
        action: 'report.export',
        dateFrom: '2026-11-01',
        dateTo: '2026-11-25',
      },
    };
    await auditLogController.manageList(ctx);
    assert.deepEqual(calls[0][1].filters, {
      action: 'report.export',
      summary: { $contains: 'manager@example.com' },
      createdAt: {
        $gte: '2026-11-01T00:00:00.000Z',
        $lte: '2026-11-25T23:59:59.999Z',
      },
    });

    const bad = { query: { dateFrom: '2026-11-25', dateTo: '2026-11-01' } };
    await auditLogController.manageList(bad);
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'INVALID_RANGE');
  } finally {
    globalThis.strapi = previous;
  }
});
