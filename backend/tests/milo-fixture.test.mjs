import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createSuggestions,
  matchThreshold,
  runMatcher,
  scoreMatch,
  selectSuggestions,
} from '../dist/src/services/matcher.js';
import {
  normalizeBrand,
  normalizeProductName,
} from '../dist/src/services/normalization.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/milo.json', import.meta.url), 'utf8'),
);

const byId = (items) => new Map(items.map((item) => [item.documentId, item]));

const candidates = () => {
  const submissions = byId(fixture.submissions);
  const groups = byId(fixture.groups);

  return fixture.candidates
    .filter((candidate) => candidate.textScore >= matchThreshold())
    .map((candidate) => {
      const submission = submissions.get(candidate.submissionId);
      const group = groups.get(candidate.groupId);
      return {
        submissionId: candidate.submissionId,
        groupId: candidate.groupId,
        textScore: candidate.textScore,
        submissionBrand: submission.brand,
        groupBrand: group.brand,
        submissionCategoryId: submission.categoryId,
        groupCategoryId: group.categoryId,
      };
    });
};

const suggestionDocuments = (calls) => (uid) => {
  calls.push(['uid', uid]);
  if (uid !== 'api::match-suggestion.match-suggestion') {
    throw new Error(`Unexpected document uid ${uid}`);
  }
  return {
    async findMany(args) {
      calls.push(['findMany', args]);
      return [];
    },
    async create(args) {
      calls.push(['suggestionCreate', args]);
      return {};
    },
  };
};

const matcherKnex = (pendingIds, candidateRows) => {
  const calls = [];
  let queryIndex = 0;

  const query = (kind) => {
    const chain = {};
    for (const method of ['joinRaw', 'leftJoin', 'whereIn', 'whereNull', 'whereNotNull', 'whereRaw']) {
      chain[method] = (...args) => {
        calls.push([method, ...args]);
        return chain;
      };
    }
    chain.select = (...args) => {
      calls.push(['select', ...args]);
      return chain;
    };
    chain.update = (value) => {
      calls.push(['update', value]);
      return Promise.resolve(pendingIds.length);
    };
    chain.then = (resolve, reject) => {
      const rows =
        kind === 'pending'
          ? pendingIds.map((submissionId) => ({ submissionId }))
          : candidateRows;
      return Promise.resolve(rows).then(resolve, reject);
    };
    return chain;
  };

  const knex = (table) => {
    calls.push(['table', table]);
    queryIndex += 1;
    if (table === 'submissions') return query('update');
    return query(queryIndex === 1 ? 'pending' : 'candidates');
  };
  knex.raw = (...args) => {
    calls.push(['raw', ...args]);
    return { raw: args };
  };
  knex.calls = calls;
  return knex;
};

test('Milo fixture normalizes cereal, drink and powder as distinct products', () => {
  for (const item of [...fixture.submissions, ...fixture.groups]) {
    const name = item.productName ?? item.canonicalName;
    assert.equal(normalizeProductName(name), item.normalizedName, name);
  }

  const submissions = byId(fixture.submissions);
  const groups = byId(fixture.groups);
  for (const candidate of fixture.candidates) {
    assert.equal(
      normalizeBrand(submissions.get(candidate.submissionId).brand),
      normalizeBrand(groups.get(candidate.groupId).brand),
    );
  }
});

test('Milo fixture produces only the three intended suggestions', () => {
  const suggestions = selectSuggestions(candidates());

  assert.deepEqual(
    suggestions.map((item) => [item.submissionId, item.groupId]),
    fixture.expected.suggestions,
  );
  for (const suggestion of suggestions) {
    assert.equal(suggestion.score, 1);
  }

  const crossProduct = candidates().find(
    (candidate) => candidate.submissionId === 'sub-cereal' && candidate.groupId === 'grp-drink',
  );
  assert.ok(crossProduct);
  assert.equal(Number(scoreMatch(crossProduct).score.toFixed(2)), 0.59);
});

test('createSuggestions only writes suggestion rows for the Milo fixture', async () => {
  const previous = globalThis.strapi;
  const calls = [];
  globalThis.strapi = { documents: suggestionDocuments(calls) };

  try {
    const created = await createSuggestions(candidates());

    assert.equal(created.length, 3);
    assert.deepEqual(
      calls.filter(([name]) => name === 'suggestionCreate').map(([, args]) => args.data.status),
      ['suggested', 'suggested', 'suggested'],
    );
    assert.deepEqual(
      [...new Set(calls.filter(([name]) => name === 'uid').map(([, uid]) => uid))],
      ['api::match-suggestion.match-suggestion'],
    );
  } finally {
    globalThis.strapi = previous;
  }
});

test('runMatcher never attaches a submission or merges a group', async () => {
  const previous = globalThis.strapi;
  const pendingIds = fixture.submissions.map((submission) => submission.documentId);
  const knex = matcherKnex(pendingIds, candidates());
  const documentCalls = [];
  const info = [];
  globalThis.strapi = {
    db: { connection: knex },
    documents: suggestionDocuments(documentCalls),
    log: { info: (message) => info.push(message), error: () => {} },
  };

  try {
    const created = await runMatcher();

    assert.equal(created.length, 3);
    assert.deepEqual(
      [...new Set(documentCalls.filter(([name]) => name === 'uid').map(([, uid]) => uid))],
      ['api::match-suggestion.match-suggestion'],
    );
    const updates = knex.calls.filter(([name]) => name === 'update');
    assert.equal(updates.length, 1);
    assert.deepEqual(Object.keys(updates[0][1]), ['match_processed_at']);
    assert.ok(
      !knex.calls.some(
        ([name, field]) => name === 'whereIn' && field === 'product_demand_group_id',
      ),
    );
    assert.ok(info.some((message) => /created 3/.test(message)));
  } finally {
    globalThis.strapi = previous;
  }
});
