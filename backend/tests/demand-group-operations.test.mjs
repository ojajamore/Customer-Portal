import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  listDemandGroupSubmissions,
  mergeDemandGroups,
  splitDemandGroup,
} from '../dist/src/services/demand-groups.js';

const UID = 'api::product-demand-group.product-demand-group';

const group = (id, documentId, canonicalName) => ({
  id,
  document_id: documentId,
  canonical_name: canonicalName,
  notes: null,
});

const makeStrapi = ({ groups, links, listRow, calls }) => {
  const groupRows = new Map(groups.map((row) => [row.document_id, row]));
  const listChain = {
    leftJoin: () => listChain,
    select: () => listChain,
    countDistinct: () => listChain,
    where: () => listChain,
    groupBy: () => listChain,
    orderByRaw: () => listChain,
    orderBy: async () => [listRow],
  };

  const connection = (table) => {
    if (table === 'product_demand_groups') {
      return {
        where: (filter) => ({
          first: async () => groupRows.get(filter.document_id) ?? null,
        }),
      };
    }
    if (table === 'product_demand_groups as g') return listChain;
    if (table === 'submissions_demand_group_lnk as l') {
      const state = { groupId: null, documentIds: null, mode: 'split' };
      const chain = {
        join: () => chain,
        where: (column, value) => {
          if (column.includes('product_demand_group_id')) state.groupId = value;
          return chain;
        },
        whereIn: (_column, values) => {
          state.documentIds = values;
          return chain;
        },
        select: () => chain,
        orderBy: async () =>
          links
            .filter(
              (link) =>
                link.product_demand_group_id === state.groupId &&
                !link.isSpam &&
                link.submissionDocumentId,
            )
            .map((link) => ({
              documentId: link.submissionDocumentId,
              reference: link.reference,
              productName: link.productName,
              brand: link.brand,
            })),
        then: (resolve, reject) =>
          Promise.resolve(
            links
              .filter(
                (link) =>
                  link.product_demand_group_id === state.groupId &&
                  state.documentIds?.includes(link.submissionDocumentId),
              )
              .map((link) => ({ id: link.id, documentId: link.submissionDocumentId })),
          ).then(resolve, reject),
      };
      return chain;
    }
    if (table === 'submissions_demand_group_lnk') {
      return {
        whereIn: (column, values) => {
          if (column === 'submission_id') {
            return {
              whereIn: async (_otherColumn, sourceIds) => {
                const targetSubmissionIds = links
                  .filter((link) => link.product_demand_group_id === 1)
                  .map((link) => link.submission_id);
                return links.filter(
                  (link) =>
                    targetSubmissionIds.includes(link.submission_id) &&
                    sourceIds.includes(link.product_demand_group_id),
                );
              },
            };
          }
          if (column === 'id') {
            return {
              del: async () => {
                calls.push(['delete', values]);
                for (const id of values) {
                  const index = links.findIndex((link) => link.id === id);
                  if (index >= 0) links.splice(index, 1);
                }
              },
              update: async (update) => {
                calls.push(['updateIds', values, update]);
                for (const link of links) {
                  if (values.includes(link.id)) {
                    link.product_demand_group_id = update.product_demand_group_id;
                  }
                }
              },
            };
          }
          return {
            update: async (update) => {
              calls.push(['update', values, update]);
              for (const link of links) {
                if (values.includes(link.product_demand_group_id)) {
                  link.product_demand_group_id = update.product_demand_group_id;
                }
              }
            },
          };
        },
      };
    }
    throw new Error(`Unexpected table ${table}`);
  };

  return {
    db: {
      connection,
      async transaction(fn) {
        return fn();
      },
    },
    documents(uid) {
      if (uid !== UID && uid !== 'api::audit-log.audit-log') throw new Error(`Unexpected uid ${uid}`);
      return {
        async create(args) {
          calls.push(['create', uid, args]);
          if (uid === UID) {
            const documentId = 'g3';
            groupRows.set(documentId, group(3, documentId, args.data.canonicalName));
            return { documentId, ...args.data };
          }
          return {};
        },
        async update(args) {
          calls.push(['updateDocument', uid, args]);
          const row = groupRows.get(args.documentId);
          if (row && args.data.status) row.status = args.data.status;
          return row;
        },
      };
    },
  };
};

const withStrapi = async (value, run) => {
  const previous = globalThis.strapi;
  globalThis.strapi = value;
  try {
    await run();
  } finally {
    globalThis.strapi = previous;
  }
};

test('merge removes duplicate links before moving submissions, keeping counts consistent', async () => {
  const links = [
    { id: 10, submission_id: 100, product_demand_group_id: 1 },
    { id: 11, submission_id: 100, product_demand_group_id: 2 },
    { id: 12, submission_id: 101, product_demand_group_id: 2 },
  ];
  const calls = [];
  const strapi = makeStrapi({
    groups: [group(1, 'g1', 'Milo Drink'), group(2, 'g2', 'Milo Cereal')],
    links,
    listRow: {
      document_id: 'g1',
      canonical_name: 'Milo Drink',
      submission_count: 2,
    },
    calls,
  });

  await withStrapi(strapi, async () => {
    const result = await mergeDemandGroups('g1', ['g2'], 'test@example.com');
    assert.equal(result.submissionCount, 2);
    assert.deepEqual(
      links.map((link) => link.product_demand_group_id),
      [1, 1],
    );
    assert.deepEqual(calls[0], ['delete', [11]]);
    assert.equal(
      calls.some(([name, , update]) => name === 'update' && update.product_demand_group_id === 1),
      true,
    );
  });
});

test('split moves selected submissions into a new group with consistent counts', async () => {
  const links = [
    {
      id: 20,
      submission_id: 200,
      submissionDocumentId: 's1',
      product_demand_group_id: 2,
      reference: 'REF-1',
      productName: 'Milo Cereal',
      brand: 'Nestlé',
      isSpam: false,
    },
    {
      id: 21,
      submission_id: 201,
      submissionDocumentId: 's2',
      product_demand_group_id: 2,
      reference: 'REF-2',
      productName: 'Milo Powder',
      brand: 'Nestlé',
      isSpam: false,
    },
  ];
  const calls = [];
  const strapi = makeStrapi({
    groups: [group(2, 'g2', 'Milo Cereal')],
    links,
    listRow: {
      document_id: 'g3',
      canonical_name: 'Milo Bar',
      submission_count: 2,
    },
    calls,
  });

  await withStrapi(strapi, async () => {
    const options = await listDemandGroupSubmissions('g2');
    assert.equal(options.meta.total, 2);

    const result = await splitDemandGroup(
      'g2',
      { canonicalName: 'Milo Bar', brand: 'Nestlé', submissionIds: ['s1', 's2'] },
      'test@example.com',
    );
    assert.equal(result.submissionCount, 2);
    assert.deepEqual(
      links.map((link) => link.product_demand_group_id),
      [3, 3],
    );
    assert.equal(
      calls.some(([name, , update]) => name === 'updateIds' && update.product_demand_group_id === 3),
      true,
    );
    assert.equal(
      calls.some(([name, uid, args]) => name === 'create' && uid.startsWith('api::audit-log') && args.data.action === 'demandGroup.split'),
      true,
    );
  });
});

test('split rejects an empty selection', async () => {
  await assert.rejects(
    () => splitDemandGroup('g2', { canonicalName: 'Milo Bar', submissionIds: [] }),
    (error) => error?.details?.[0]?.field === 'submissionIds',
  );
});
