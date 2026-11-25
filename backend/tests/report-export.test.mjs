import assert from 'node:assert/strict';
import test from 'node:test';
import submissionModule from '../dist/src/api/submission/controllers/submission.js';

const submissionController = submissionModule.default;
import { exportSubmissionsCsv } from '../dist/src/services/reports.js';

const reportKnex = (rows) => {
  const calls = [];
  const chain = {};
  for (const method of ['leftJoin', 'select', 'where', 'orderBy', 'modify', 'limit']) {
    chain[method] = (...args) => {
      calls.push([method, ...args]);
      if (method === 'modify') args[0](chain);
      return chain;
    };
  }
  chain.then = (resolve, reject) => Promise.resolve(rows).then(resolve, reject);
  const knex = (table) => {
    calls.push(['table', table]);
    return chain;
  };
  knex.calls = calls;
  return knex;
};

test('report export filters by date range and escapes CSV cells', async () => {
  const previous = globalThis.strapi;
  const knex = reportKnex([
    {
      reference: 'REF-1',
      created_at: '2026-11-10T10:00:00.000Z',
      type: 'product_suggestion',
      product_name: 'Milo, "Dark"',
      brand: 'Nestle',
      category: 'Drinks',
      store_location: 'Lagos',
      status: 'new',
      priority: 'normal',
      rating: null,
      feedback_category: null,
      comments: 'Line one\nLine two',
    },
  ]);
  globalThis.strapi = { db: { connection: knex } };

  try {
    const result = await exportSubmissionsCsv({
      dateFrom: '2026-11-01',
      dateTo: '2026-11-25',
    });

    assert.deepEqual(result.meta, {
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-11-25T23:59:59.999Z',
      count: 1,
      truncated: false,
    });
    assert.ok(
      knex.calls.some(
        (call) => call[0] === 'where' && call[1] === 's.created_at' && call[2] === '>=',
      ),
    );
    assert.ok(
      knex.calls.some(
        (call) => call[0] === 'where' && call[1] === 's.created_at' && call[2] === '<=',
      ),
    );
    assert.ok(knex.calls.some((call) => call[0] === 'where' && call[1] === 's.is_spam'));
    assert.match(result.csv, /^Reference,Submitted at,Type,Product,Brand,Category,Store,Status,Priority,Rating,Feedback category,Comments\r\n/);
    assert.match(result.csv, /"Milo, ""Dark"""/);
    assert.match(result.csv, /"Line one\nLine two"/);
  } finally {
    globalThis.strapi = previous;
  }
});

test('report export rejects invalid date ranges', async () => {
  const previous = globalThis.strapi;
  globalThis.strapi = { db: { connection: reportKnex([]) } };

  const errorFor = async (query) => {
    try {
      await exportSubmissionsCsv(query);
    } catch (error) {
      return error;
    }
    throw new Error('Expected export validation error');
  };

  try {
    const invalidFormat = await errorFor({ dateFrom: '2026-02-30', dateTo: '2026-11-25' });
    assert.equal(invalidFormat.status, 400);
    assert.equal(invalidFormat.details[0].field, 'dateFrom');
    assert.equal(invalidFormat.details[0].rule, 'format');

    const reversed = await errorFor({ dateFrom: '2026-11-25', dateTo: '2026-11-01' });
    assert.equal(reversed.status, 400);
    assert.equal(reversed.details[0].field, 'dateTo');
    assert.equal(reversed.details[0].rule, 'range');
  } finally {
    globalThis.strapi = previous;
  }
});

test('report export neutralises formula prefixes', async () => {
  const previous = globalThis.strapi;
  const prefixes = ['=', '+', '-', '@', '\t', '\r'];
  const knex = reportKnex(
    prefixes.map((prefix, index) => ({ reference: `${prefix}DANGER-${index}` })),
  );
  globalThis.strapi = { db: { connection: knex } };

  try {
    const result = await exportSubmissionsCsv({});
    for (const prefix of prefixes) {
      assert.ok(
        result.csv.includes(`'${prefix}DANGER`),
        `prefix ${JSON.stringify(prefix)} was not neutralised`,
      );
    }
    assert.equal(result.meta.truncated, false);
  } finally {
    globalThis.strapi = previous;
  }
});

test('report export caps rows and reports truncation', async () => {
  const previous = globalThis.strapi;
  const previousLimit = process.env.REPORT_EXPORT_MAX_ROWS;
  process.env.REPORT_EXPORT_MAX_ROWS = '2';
  const knex = reportKnex(
    Array.from({ length: 4 }, (_, index) => ({ reference: `REF-${index}` })),
  );
  globalThis.strapi = { db: { connection: knex } };

  try {
    const result = await exportSubmissionsCsv({});
    assert.equal(result.meta.count, 2);
    assert.equal(result.meta.truncated, true);
    assert.ok(knex.calls.some((call) => call[0] === 'limit' && call[1] === 3));
    assert.match(result.csv, /REF-0/);
    assert.doesNotMatch(result.csv, /REF-2/);
  } finally {
    globalThis.strapi = previous;
    if (previousLimit === undefined) delete process.env.REPORT_EXPORT_MAX_ROWS;
    else process.env.REPORT_EXPORT_MAX_ROWS = previousLimit;
  }
});

test('successful report export writes an audit entry with range and count', async () => {
  const previous = globalThis.strapi;
  const audits = [];
  const headers = {};
  const ctx = {
    query: { dateFrom: '2026-11-01', dateTo: '2026-11-05' },
    state: { user: { email: 'manager@example.com' } },
    set: (name, value) => {
      headers[name] = value;
    },
  };
  globalThis.strapi = {
    db: { connection: reportKnex([{ reference: 'REF-1' }]) },
    documents: () => ({
      create: async (args) => {
        audits.push(args);
        return {};
      },
    }),
  };

  try {
    await submissionController.exportReport(ctx);
    assert.equal(ctx.status, 200);
    assert.ok(ctx.body.startsWith('\uFEFFReference,'));
    assert.match(
      headers['Content-Disposition'],
      /filename="submissions-2026-11-01-to-2026-11-05\.csv"/,
    );
    assert.equal(audits.length, 1);
    assert.equal(audits[0].data.action, 'report.export');
    assert.equal(audits[0].data.entityId, 'reports-export');
    assert.match(audits[0].data.summary, /Exported 1 rows/);
    assert.match(audits[0].data.summary, /from 2026-11-01 to 2026-11-05/);
    assert.match(audits[0].data.summary, /truncated=false/);
    assert.match(audits[0].data.summary, /manager@example\.com/);
  } finally {
    globalThis.strapi = previous;
  }
});
