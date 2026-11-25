import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSuggestions,
  fetchPendingSubmissionIds,
  isMatchCronEnabled,
  markSubmissionsProcessed,
  matchCronSchedule,
  registerMatchCron,
  scoreMatch,
  selectSuggestions,
} from '../dist/src/services/matcher.js';

const withEnv = async (values, fn) => {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const pendingKnex = (rows) => {
  const calls = [];
  const query = {
    select(...args) {
      calls.push(['select', ...args]);
      return query;
    },
    whereIn(...args) {
      calls.push(['whereIn', ...args]);
      return query;
    },
    whereNull(...args) {
      calls.push(['whereNull', ...args]);
      return query;
    },
    whereNotNull(...args) {
      calls.push(['whereNotNull', ...args]);
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve(rows).then(resolve, reject);
    },
  };
  const knex = (table) => {
    calls.push(['table', table]);
    return query;
  };
  knex.calls = calls;
  return knex;
};

const updateKnex = (updated) => {
  const calls = [];
  const query = {
    whereIn(...args) {
      calls.push(['whereIn', ...args]);
      return query;
    },
    whereNull(...args) {
      calls.push(['whereNull', ...args]);
      return query;
    },
    update(value) {
      calls.push(['update', value]);
      return Promise.resolve(updated);
    },
  };
  const knex = (table) => {
    calls.push(['table', table]);
    return query;
  };
  knex.calls = calls;
  return knex;
};

const candidate = (submissionId, groupId, textScore, extra = {}) => ({
  submissionId,
  groupId,
  textScore,
  ...extra,
});

test('same brand and category rank above a string-only match', () => {
  const plain = scoreMatch(candidate('s1', 'g1', 0.6));
  const boosted = scoreMatch(
    candidate('s2', 'g2', 0.6, {
      submissionBrand: 'Nestlé',
      groupBrand: 'NESTLE',
      submissionCategoryId: 4,
      groupCategoryId: 4,
    }),
  );

  assert.ok(boosted.score > plain.score);
  assert.equal(boosted.score, 0.75);
});

test('limits suggestions to three per submission set and keeps the best per submission', () => {
  const suggestions = selectSuggestions([
    candidate('s1', 'g1', 0.7),
    candidate('s1', 'g2', 0.9),
    candidate('s2', 'g3', 0.8),
    candidate('s3', 'g4', 0.75),
    candidate('s4', 'g5', 0.6),
  ]);

  assert.equal(suggestions.length, 3);
  assert.deepEqual(
    suggestions.map((item) => [item.submissionId, item.groupId]),
    [
      ['s1', 'g2'],
      ['s2', 'g3'],
      ['s3', 'g4'],
    ],
  );
});

test('cron settings default to enabled every five minutes', async () => {
  await withEnv(
    { MATCH_CRON_ENABLED: undefined, MATCH_CRON_SCHEDULE: undefined, TZ: undefined },
    () => {
      assert.equal(isMatchCronEnabled(), true);
      assert.equal(matchCronSchedule(), '*/5 * * * *');
    },
  );

  await withEnv({ MATCH_CRON_ENABLED: 'false' }, () => {
    assert.equal(isMatchCronEnabled(), false);
  });

  await withEnv({ MATCH_CRON_SCHEDULE: '*/15 * * * *' }, () => {
    assert.equal(matchCronSchedule(), '*/15 * * * *');
  });
});

test('registers the matcher cron task with a schedule and timezone', async () => {
  await withEnv(
    { MATCH_CRON_ENABLED: undefined, MATCH_CRON_SCHEDULE: undefined, TZ: 'Europe/London' },
    () => {
      const added = [];
      const registered = registerMatchCron({
        cron: {
          add(tasks) {
            added.push(tasks);
          },
        },
      });

      assert.equal(registered, true);
      assert.equal(added.length, 1);
      assert.deepEqual(Object.keys(added[0]), ['match-suggestions']);
      assert.equal(typeof added[0]['match-suggestions'].task, 'function');
      assert.deepEqual(added[0]['match-suggestions'].options, {
        rule: '*/5 * * * *',
        tz: 'Europe/London',
      });
    },
  );
});

test('pending submissions exclude rows already marked processed', async () => {
  const previous = globalThis.strapi;
  const knex = pendingKnex([{ submissionId: 's1' }, { submissionId: 's2' }]);
  globalThis.strapi = { db: { connection: knex } };

  try {
    const ids = await fetchPendingSubmissionIds();

    assert.deepEqual(ids, ['s1', 's2']);
    assert.deepEqual(knex.calls[0], ['table', 'submissions as s']);
    assert.deepEqual(knex.calls[1], ['select', 's.document_id as submissionId']);
    assert.deepEqual(knex.calls[2][0], 'whereIn');
    assert.deepEqual(knex.calls[2][2], ['missing_product', 'product_suggestion']);
    assert.deepEqual(knex.calls[3], ['whereNull', 's.match_processed_at']);
    assert.deepEqual(knex.calls[4], ['whereNotNull', 's.normalized_name']);
  } finally {
    globalThis.strapi = previous;
  }
});

test('markSubmissionsProcessed only updates rows still missing a timestamp', async () => {
  const previous = globalThis.strapi;
  const knex = updateKnex(2);
  globalThis.strapi = { db: { connection: knex } };

  try {
    assert.equal(await markSubmissionsProcessed([]), 0);
    assert.equal(knex.calls.length, 0);

    const updated = await markSubmissionsProcessed(['s1', 's2']);

    assert.equal(updated, 2);
    assert.deepEqual(knex.calls[0], ['table', 'submissions']);
    assert.deepEqual(knex.calls[1], ['whereIn', 'document_id', ['s1', 's2']]);
    assert.deepEqual(knex.calls[2], ['whereNull', 'match_processed_at']);
    assert.equal(knex.calls[3][0], 'update');
    assert.match(knex.calls[3][1].match_processed_at, /^\d{4}-\d{2}-\d{2}T/);
  } finally {
    globalThis.strapi = previous;
  }
});

test('a rejected suggestion suppresses automatic re-suggestion', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  globalThis.strapi = {
    documents(uid) {
      assert.equal(uid, 'api::match-suggestion.match-suggestion');
      return {
        async findMany(args) {
          calls.push(['findMany', args]);
          return [{ documentId: 'existing' }];
        },
        async create(args) {
          calls.push(['create', args]);
          return {};
        },
      };
    },
  };

  try {
    const created = await createSuggestions([candidate('s1', 'g1', 0.91)]);

    assert.deepEqual(created, []);
    const findMany = calls.find(([name]) => name === 'findMany')[1];
    assert.equal(findMany.filters.status, undefined);
    assert.ok(!calls.some(([name]) => name === 'create'));
  } finally {
    globalThis.strapi = previous;
  }
});
