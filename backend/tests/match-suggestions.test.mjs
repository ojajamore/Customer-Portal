import assert from 'node:assert/strict';
import test from 'node:test';
import {
  confirmMatchSuggestion,
  createGroupFromSuggestion,
  listMatchSuggestions,
  rejectMatchSuggestion,
} from '../dist/src/services/match-suggestions.js';

const suggestionRow = () => ({
  documentId: 'ms1',
  score: '0.8123',
  status: 'suggested',
  reviewedBy: null,
  reviewedAt: null,
  createdAt: '2026-11-24T12:00:00.000Z',
  submission: {
    documentId: 's1',
    reference: 'REF-1',
    productName: 'Milo Cereal',
    brand: 'Nestle',
    normalizedName: 'milo cereal',
    category: { documentId: 'c1' },
  },
  demandGroup: {
    documentId: 'g1',
    canonicalName: 'Milo Drink',
    normalizedName: 'milo drink',
    brand: 'Nestle',
    status: 'active',
  },
});

const stubDocuments = (rows, calls) => (uid) => {
  calls.push(['uid', uid]);
  return {
    async findMany(args) {
      calls.push(['findMany', args]);
      return rows;
    },
    async count(args) {
      calls.push(['count', args]);
      return rows.length;
    },
  };
};

const stubConfirm = (initial, calls) => {
  let current = initial;
  let groupCanonicalName;
  return {
    documents(uid) {
      if (uid === 'api::match-suggestion.match-suggestion') {
        return {
          async findOne(args) {
            calls.push(['findOne', args]);
            return current;
          },
          async update(args) {
            calls.push(['suggestionUpdate', args]);
            current = { ...current, ...args.data };
            if (typeof args.data.demandGroup === 'string') {
              current.demandGroup = {
                documentId: args.data.demandGroup,
                canonicalName: groupCanonicalName ?? current.demandGroup?.canonicalName,
              };
            }
            return current;
          },
        };
      }
      if (uid === 'api::submission.submission') {
        return {
          async update(args) {
            calls.push(['submissionUpdate', args]);
            return {};
          },
        };
      }
      if (uid === 'api::audit-log.audit-log') {
        return {
          async create(args) {
            calls.push(['auditCreate', args]);
            return {};
          },
        };
      }
      if (uid === 'api::product-demand-group.product-demand-group') {
        return {
          async create(args) {
            calls.push(['groupCreate', args]);
            groupCanonicalName = args.data.canonicalName;
            return { documentId: 'g2', ...args.data };
          },
        };
      }
      if (uid === 'api::product-category.product-category') {
        return {
          async findOne(args) {
            calls.push(['categoryFindOne', args]);
            return { documentId: args.documentId };
          },
        };
      }
      throw new Error(`Unexpected uid ${uid}`);
    },
    db: {
      async transaction(fn) {
        calls.push(['transaction']);
        return fn();
      },
    },
  };
};

test('lists suggested matches with compared text and pagination', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  globalThis.strapi = { documents: stubDocuments([suggestionRow()], calls) };

  try {
    const result = await listMatchSuggestions({ status: 'suggested', page: 2, pageSize: 10 });

    assert.deepEqual(calls[0], ['uid', 'api::match-suggestion.match-suggestion']);
    const findMany = calls.find(([name]) => name === 'findMany')[1];
    assert.deepEqual(findMany.filters, { status: 'suggested' });
    assert.deepEqual(findMany.sort, ['score:desc', 'createdAt:desc']);
    assert.equal(findMany.limit, 10);
    assert.equal(findMany.offset, 10);
    assert.ok(findMany.populate.submission);
    assert.ok(findMany.populate.demandGroup);

    assert.equal(result.meta.total, 1);
    assert.equal(result.data.length, 1);
    assert.deepEqual(result.data[0], {
      id: 'ms1',
      documentId: 'ms1',
      status: 'suggested',
      score: 0.8123,
      submission: {
        documentId: 's1',
        reference: 'REF-1',
        productName: 'Milo Cereal',
        brand: 'Nestle',
        normalizedName: 'milo cereal',
      },
      demandGroup: {
        documentId: 'g1',
        canonicalName: 'Milo Drink',
        normalizedName: 'milo drink',
        brand: 'Nestle',
        status: 'active',
      },
      comparedText: {
        submission: 'Milo Cereal',
        demandGroup: 'Milo Drink',
        submissionNormalized: 'milo cereal',
        demandGroupNormalized: 'milo drink',
      },
      reviewedBy: null,
      reviewedAt: null,
      createdAt: '2026-11-24T12:00:00.000Z',
    });
  } finally {
    globalThis.strapi = previous;
  }
});

test('defaults to pending suggestions and rejects unknown statuses', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  globalThis.strapi = { documents: stubDocuments([], calls) };

  try {
    await listMatchSuggestions({});
    assert.deepEqual(calls.find(([name]) => name === 'findMany')[1].filters, {
      status: 'suggested',
    });

    await assert.rejects(
      listMatchSuggestions({ status: 'unknown' }),
      (error) => error.status === 400 && error.code === 'VALIDATION_ERROR',
    );
  } finally {
    globalThis.strapi = previous;
  }
});

test('confirming attaches the submission, marks the suggestion confirmed and writes an audit', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  globalThis.strapi = stubConfirm(suggestionRow(), calls);

  try {
    const result = await confirmMatchSuggestion('ms1', {
      email: 'manager@example.com',
    });

    assert.equal(calls[0][0], 'findOne');
    assert.equal(calls[1][0], 'transaction');
    assert.deepEqual(calls[2], [
      'submissionUpdate',
      { documentId: 's1', data: { demandGroup: 'g1' } },
    ]);
    assert.equal(calls[3][0], 'suggestionUpdate');
    assert.equal(calls[3][1].documentId, 'ms1');
    assert.equal(calls[3][1].data.status, 'confirmed');
    assert.equal(calls[3][1].data.reviewedBy, 'manager@example.com');
    assert.match(calls[3][1].data.reviewedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(calls[4][0], 'auditCreate');
    assert.equal(calls[4][1].data.action, 'matchSuggestion.confirm');
    assert.equal(calls[4][1].data.entityType, 'api::match-suggestion.match-suggestion');
    assert.equal(calls[4][1].data.entityId, 'ms1');
    assert.match(calls[4][1].data.summary, /REF-1/);
    assert.match(calls[4][1].data.summary, /Milo Drink/);
    assert.equal(result.status, 'confirmed');
    assert.deepEqual(result.comparedText, {
      submission: 'Milo Cereal',
      demandGroup: 'Milo Drink',
      submissionNormalized: 'milo cereal',
      demandGroupNormalized: 'milo drink',
    });
  } finally {
    globalThis.strapi = previous;
  }
});

test('confirming is idempotent and refuses rejected or missing suggestions', async () => {
  const previous = globalThis.strapi;

  try {
    const confirmed = suggestionRow();
    confirmed.status = 'confirmed';
    const confirmedCalls = [];
    globalThis.strapi = stubConfirm(confirmed, confirmedCalls);
    const replay = await confirmMatchSuggestion('ms1');
    assert.equal(replay.status, 'confirmed');
    assert.deepEqual(confirmedCalls.map(([name]) => name), ['findOne']);

    const rejected = suggestionRow();
    rejected.status = 'rejected';
    const rejectedCalls = [];
    globalThis.strapi = stubConfirm(rejected, rejectedCalls);
    await assert.rejects(
      confirmMatchSuggestion('ms1'),
      (error) => error.status === 400 && error.code === 'VALIDATION_ERROR',
    );
    assert.deepEqual(rejectedCalls.map(([name]) => name), ['findOne']);

    const missingCalls = [];
    globalThis.strapi = stubConfirm(null, missingCalls);
    await assert.rejects(
      confirmMatchSuggestion('missing'),
      (error) => error.status === 404 && error.code === 'NOT_FOUND',
    );
  } finally {
    globalThis.strapi = previous;
  }
});

test('rejecting marks the suggestion rejected and writes an audit without changing the submission', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  globalThis.strapi = stubConfirm(suggestionRow(), calls);

  try {
    const result = await rejectMatchSuggestion('ms1', {
      email: 'manager@example.com',
    });

    assert.equal(calls[0][0], 'findOne');
    assert.equal(calls[1][0], 'transaction');
    assert.ok(!calls.some(([name]) => name === 'submissionUpdate'));
    assert.equal(calls[2][0], 'suggestionUpdate');
    assert.equal(calls[2][1].documentId, 'ms1');
    assert.equal(calls[2][1].data.status, 'rejected');
    assert.equal(calls[2][1].data.reviewedBy, 'manager@example.com');
    assert.match(calls[2][1].data.reviewedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(calls[3][0], 'auditCreate');
    assert.equal(calls[3][1].data.action, 'matchSuggestion.reject');
    assert.equal(calls[3][1].data.entityType, 'api::match-suggestion.match-suggestion');
    assert.equal(calls[3][1].data.entityId, 'ms1');
    assert.match(calls[3][1].data.summary, /REF-1/);
    assert.match(calls[3][1].data.summary, /Milo Drink/);
    assert.equal(result.status, 'rejected');
  } finally {
    globalThis.strapi = previous;
  }
});

test('rejecting is idempotent and refuses confirmed or missing suggestions', async () => {
  const previous = globalThis.strapi;

  try {
    const rejected = suggestionRow();
    rejected.status = 'rejected';
    const rejectedCalls = [];
    globalThis.strapi = stubConfirm(rejected, rejectedCalls);
    const replay = await rejectMatchSuggestion('ms1');
    assert.equal(replay.status, 'rejected');
    assert.deepEqual(rejectedCalls.map(([name]) => name), ['findOne']);

    const confirmed = suggestionRow();
    confirmed.status = 'confirmed';
    const confirmedCalls = [];
    globalThis.strapi = stubConfirm(confirmed, confirmedCalls);
    await assert.rejects(
      rejectMatchSuggestion('ms1'),
      (error) => error.status === 400 && error.code === 'VALIDATION_ERROR',
    );
    assert.deepEqual(confirmedCalls.map(([name]) => name), ['findOne']);

    const missingCalls = [];
    globalThis.strapi = stubConfirm(null, missingCalls);
    await assert.rejects(
      rejectMatchSuggestion('missing'),
      (error) => error.status === 404 && error.code === 'NOT_FOUND',
    );
  } finally {
    globalThis.strapi = previous;
  }
});

test('creating a new group attaches the submission and confirms the suggestion', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  globalThis.strapi = stubConfirm(suggestionRow(), calls);

  try {
    const result = await createGroupFromSuggestion('ms1', {}, {
      email: 'manager@example.com',
    });

    const names = calls.map(([name]) => name);
    assert.equal(names[0], 'findOne');
    assert.equal(names[1], 'transaction');
    assert.ok(names.includes('groupCreate'));
    assert.ok(names.includes('submissionUpdate'));
    assert.ok(names.includes('suggestionUpdate'));
    assert.ok(names.includes('auditCreate'));

    assert.deepEqual(calls.find(([name]) => name === 'groupCreate')[1].data, {
      canonicalName: 'Milo Cereal',
      normalizedName: 'milo cereal',
      brand: 'Nestle',
      category: 'c1',
    });
    assert.deepEqual(calls.find(([name]) => name === 'submissionUpdate')[1], {
      documentId: 's1',
      data: { demandGroup: 'g2' },
    });
    const suggestionUpdate = calls.find(([name]) => name === 'suggestionUpdate')[1];
    assert.equal(suggestionUpdate.documentId, 'ms1');
    assert.equal(suggestionUpdate.data.status, 'confirmed');
    assert.equal(suggestionUpdate.data.demandGroup, 'g2');
    assert.equal(suggestionUpdate.data.reviewedBy, 'manager@example.com');
    assert.match(suggestionUpdate.data.reviewedAt, /^\d{4}-\d{2}-\d{2}T/);

    const audit = calls.find(([name]) => name === 'auditCreate')[1];
    assert.equal(audit.data.action, 'matchSuggestion.createGroup');
    assert.equal(audit.data.entityType, 'api::product-demand-group.product-demand-group');
    assert.equal(audit.data.entityId, 'g2');
    assert.match(audit.data.summary, /REF-1/);
    assert.match(audit.data.summary, /Milo Cereal/);

    assert.equal(result.status, 'confirmed');
    assert.equal(result.demandGroup.documentId, 'g2');
    assert.equal(result.demandGroup.canonicalName, 'Milo Cereal');
  } finally {
    globalThis.strapi = previous;
  }
});

test('creating a new group accepts overrides and refuses resolved suggestions', async () => {
  const previous = globalThis.strapi;

  try {
    const overrideCalls = [];
    globalThis.strapi = stubConfirm(suggestionRow(), overrideCalls);
    const overridden = await createGroupFromSuggestion(
      'ms1',
      { canonicalName: 'Milo Powder' },
      { email: 'manager@example.com' },
    );
    assert.equal(
      overrideCalls.find(([name]) => name === 'groupCreate')[1].data.canonicalName,
      'Milo Powder',
    );
    assert.equal(overridden.demandGroup.canonicalName, 'Milo Powder');

    const rejected = suggestionRow();
    rejected.status = 'rejected';
    const rejectedCalls = [];
    globalThis.strapi = stubConfirm(rejected, rejectedCalls);
    await assert.rejects(
      createGroupFromSuggestion('ms1', {}, { email: 'manager@example.com' }),
      (error) => error.status === 400 && error.code === 'VALIDATION_ERROR',
    );
    assert.deepEqual(rejectedCalls.map(([name]) => name), ['findOne']);

    const confirmed = suggestionRow();
    confirmed.status = 'confirmed';
    const confirmedCalls = [];
    globalThis.strapi = stubConfirm(confirmed, confirmedCalls);
    const replay = await createGroupFromSuggestion('ms1', {}, { email: 'manager@example.com' });
    assert.equal(replay.status, 'confirmed');
    assert.deepEqual(confirmedCalls.map(([name]) => name), ['findOne']);
  } finally {
    globalThis.strapi = previous;
  }
});
