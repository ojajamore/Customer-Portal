import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAnalyticsOverview,
  getFeedbackAnalytics,
  getProductsAnalytics,
} from '../dist/src/services/analytics.js';

const analyticsKnex = (results) => {
  const calls = [];
  let queryIndex = 0;

  const query = (index) => {
    const chain = {};
    for (const method of ['select', 'count', 'where', 'groupBy', 'groupByRaw', 'orderByRaw']) {
      chain[method] = (...args) => {
        calls.push([method, ...args]);
        return chain;
      };
    }
    chain.then = (resolve, reject) =>
      Promise.resolve(results[index]).then(resolve, reject);
    return chain;
  };

  const knex = (table) => {
    calls.push(['table', table]);
    return query(queryIndex++);
  };
  knex.raw = (...args) => {
    calls.push(['raw', ...args]);
    return { raw: args };
  };
  knex.calls = calls;
  return knex;
};

test('analytics overview returns contract counts and a 30-day trend', async () => {
  const previous = globalThis.strapi;
  const knex = analyticsKnex([
    [
      { type: 'missing_product', count: '2' },
      { type: 'product_feedback', count: '1' },
    ],
    [{ status: 'new', count: '3' }],
    [
      { priority: 'normal', count: '2' },
      { priority: 'urgent', count: '1' },
    ],
    [
      { date: '2026-11-23', count: '1' },
      { date: '2026-11-25', count: '2' },
    ],
  ]);
  globalThis.strapi = { db: { connection: knex } };

  try {
    const result = await getAnalyticsOverview(new Date('2026-11-25T12:00:00.000Z'));

    assert.deepEqual(result.counts.type, {
      missing_product: 2,
      product_suggestion: 0,
      product_feedback: 1,
      shopping_experience: 0,
    });
    assert.deepEqual(result.counts.status, {
      new: 3,
      under_review: 0,
      planned: 0,
      resolved: 0,
      declined: 0,
    });
    assert.deepEqual(result.counts.priority, {
      low: 0,
      normal: 2,
      high: 0,
      urgent: 1,
    });
    assert.deepEqual(result.meta, {
      total: 3,
      days: 30,
      from: '2026-10-27',
      to: '2026-11-25',
    });

    assert.equal(result.trend.length, 30);
    assert.deepEqual(result.trend[0], { date: '2026-10-27', count: 0 });
    assert.deepEqual(result.trend.at(-1), { date: '2026-11-25', count: 2 });
    assert.equal(result.trend.find((day) => day.date === '2026-11-23').count, 1);
    assert.equal(result.trend.filter((day) => day.count > 0).length, 2);

    const whereCalls = knex.calls.filter(([name]) => name === 'where');
    assert.equal(whereCalls.length, 5);
    assert.equal(
      whereCalls.filter((call) => call[1] === 'is_spam' && call[2] === false).length,
      4,
    );
    assert.deepEqual(
      whereCalls.find(([, field]) => field === 'created_at'),
      ['where', 'created_at', '>=', '2026-10-27T00:00:00.000Z'],
    );
  } finally {
    globalThis.strapi = previous;
  }
});

const productsKnex = (results) => {
  const calls = [];
  let queryIndex = 0;

  const query = (index) => {
    const chain = {};
    for (const method of [
      'select',
      'countDistinct',
      'where',
      'join',
      'leftJoin',
      'groupBy',
      'orderBy',
      'orderByRaw',
    ]) {
      chain[method] = (...args) => {
        calls.push([method, ...args]);
        return chain;
      };
    }
    chain.then = (resolve, reject) =>
      Promise.resolve(results[index]).then(resolve, reject);
    return chain;
  };

  const knex = (table) => {
    calls.push(['table', table]);
    return query(queryIndex++);
  };
  knex.raw = (...args) => {
    calls.push(['raw', ...args]);
    return { raw: args };
  };
  knex.calls = calls;
  return knex;
};

test('analytics products ranks groups and zero-fills an eight-week trend', async () => {
  const previous = globalThis.strapi;
  const knex = productsKnex([
    [
      {
        document_id: 'g2',
        canonical_name: 'Milo Chocolate Drink',
        normalized_name: 'milo chocolate drink',
        brand: 'Nestlé S.A.',
        status: 'active',
        submission_count: '5',
      },
      {
        document_id: 'g1',
        canonical_name: 'Milo Cereal',
        normalized_name: 'milo cereal',
        brand: 'Nestlé S.A.',
        status: 'active',
        submission_count: '3',
      },
      {
        document_id: 'g3',
        canonical_name: 'Milo Powder',
        normalized_name: 'milo powder',
        brand: 'Nestlé S.A.',
        status: 'active',
        submission_count: '3',
      },
      {
        document_id: 'g4',
        canonical_name: 'Unused Group',
        normalized_name: 'unused group',
        brand: null,
        status: 'active',
        submission_count: '0',
      },
    ],
    [
      { group_id: 'g2', week: '2026-11-16', count: '3' },
      { group_id: 'g2', week: '2026-11-23', count: '2' },
      { group_id: 'g1', week: '2026-11-23', count: '1' },
      { group_id: 'g3', week: '2026-11-16', count: '1' },
    ],
  ]);
  globalThis.strapi = { db: { connection: knex } };

  try {
    const result = await getProductsAnalytics(new Date('2026-11-25T12:00:00.000Z'));

    assert.deepEqual(result.meta, {
      weeks: 8,
      from: '2026-10-05',
      to: '2026-11-23',
    });
    assert.deepEqual(result.data.map((group) => group.documentId), ['g2', 'g1', 'g3', 'g4']);
    assert.deepEqual(result.data.map((group) => group.submissionCount), [5, 3, 3, 0]);
    assert.equal(result.data[0].canonicalName, 'Milo Chocolate Drink');
    assert.equal(result.data[0].weeklyTrend.length, 8);
    assert.deepEqual(result.data[0].weeklyTrend[0], { week: '2026-10-05', count: 0 });
    assert.deepEqual(result.data[0].weeklyTrend.at(-1), { week: '2026-11-23', count: 2 });
    assert.deepEqual(result.data[0].weeklyTrend.at(-2), { week: '2026-11-16', count: 3 });
    assert.deepEqual(result.data[1].weeklyTrend.at(-1), { week: '2026-11-23', count: 1 });
    assert.deepEqual(result.data[3].weeklyTrend.at(-1), { week: '2026-11-23', count: 0 });

    const whereCalls = knex.calls.filter(([name]) => name === 'where');
    assert.ok(whereCalls.some((call) => call[1] === 'g.status' && call[2] === 'active'));
    assert.equal(
      whereCalls.filter((call) => call[1] === 's.is_spam' && call[2] === false).length,
      1,
    );
    assert.deepEqual(
      whereCalls.find(([, field]) => field === 's.created_at'),
      ['where', 's.created_at', '>=', '2026-10-05T00:00:00.000Z'],
    );
  } finally {
    globalThis.strapi = previous;
  }
});

const feedbackKnex = (results) => {
  const calls = [];
  let queryIndex = 0;

  const query = (index) => {
    const chain = {};
    for (const method of ['select', 'count', 'where', 'whereNotNull', 'groupBy']) {
      chain[method] = (...args) => {
        calls.push([method, ...args]);
        return chain;
      };
    }
    chain.then = (resolve, reject) =>
      Promise.resolve(results[index]).then(resolve, reject);
    return chain;
  };

  const knex = (table) => {
    calls.push(['table', table]);
    return query(queryIndex++);
  };
  knex.calls = calls;
  return knex;
};

test('analytics feedback returns rating distribution and ranked categories', async () => {
  const previous = globalThis.strapi;
  const knex = feedbackKnex([
    [
      { rating: '4', count: '2' },
      { rating: '5', count: '3' },
      { rating: '1', count: '1' },
    ],
    [
      { feedback_category: 'quality', count: '4' },
      { feedback_category: 'price', count: '2' },
      { feedback_category: 'food_safety', count: '2' },
      { feedback_category: 'other', count: '1' },
    ],
  ]);
  globalThis.strapi = { db: { connection: knex } };

  try {
    const result = await getFeedbackAnalytics();

    assert.deepEqual(result.ratingDistribution, [
      { rating: 1, count: 1 },
      { rating: 2, count: 0 },
      { rating: 3, count: 0 },
      { rating: 4, count: 2 },
      { rating: 5, count: 3 },
    ]);
    assert.deepEqual(result.meta, { total: 6, categories: 11 });
    assert.equal(result.topCategories.length, 11);
    assert.deepEqual(result.topCategories.slice(0, 4), [
      { category: 'quality', count: 4 },
      { category: 'food_safety', count: 2 },
      { category: 'price', count: 2 },
      { category: 'other', count: 1 },
    ]);
    assert.deepEqual(result.topCategories.at(-1), {
      category: 'store_layout',
      count: 0,
    });

    const whereCalls = knex.calls.filter(([name]) => name === 'where');
    assert.equal(
      whereCalls.filter((call) => call[1] === 'is_spam' && call[2] === false).length,
      2,
    );
  } finally {
    globalThis.strapi = previous;
  }
});
