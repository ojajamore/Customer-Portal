import assert from 'node:assert/strict';
import test from 'node:test';
import categoryModule from '../dist/src/api/product-category/controllers/product-category.js';

const categoryController = categoryModule.default;

const UID = 'api::product-category.product-category';

const makeStrapi = (categories, calls) => ({
  documents(uid) {
    if (uid !== UID && uid !== 'api::audit-log.audit-log') {
      throw new Error(`Unexpected uid ${uid}`);
    }
    return {
      async findMany(args) {
        calls.push(['findMany', uid, args]);
        return categories;
      },
      async findOne(args) {
        calls.push(['findOne', uid, args]);
        return categories.find((category) => category.documentId === args.documentId) ?? null;
      },
      async update(args) {
        calls.push(['update', uid, args]);
        const category = categories.find((item) => item.documentId === args.documentId);
        return { ...category, ...args.data };
      },
      async create(args) {
        calls.push(['audit', uid, args]);
        return {};
      },
    };
  },
});

const withStrapi = async (value, run) => {
  const previous = globalThis.strapi;
  globalThis.strapi = value;
  try {
    await run();
  } finally {
    globalThis.strapi = previous;
  }
};

test('category settings list includes inactive categories', async () => {
  const calls = [];
  await withStrapi(
    makeStrapi(
      [
        { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
        { documentId: 'c2', name: 'Other', slug: 'other', active: false, sortOrder: 9 },
      ],
      calls,
    ),
    async () => {
      const ctx = {};
      await categoryController.manageCategorySettings(ctx);
      assert.deepEqual(ctx.body.data, [
        { id: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
        { id: 'c2', name: 'Other', slug: 'other', active: false, sortOrder: 9 },
      ]);
      assert.deepEqual(calls[0][2], { sort: 'sortOrder:asc' });
    },
  );
});

test('category settings update changes only active and sortOrder and writes an audit entry', async () => {
  const calls = [];
  const categories = [
    { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
  ];
  await withStrapi(makeStrapi(categories, calls), async () => {
    const ctx = {
      params: { id: 'c1' },
      request: { body: { active: false, sortOrder: 4, name: 'hacked' } },
      state: { user: { email: 'manager@example.com' } },
    };
    await categoryController.manageCategoryUpdate(ctx);
    assert.equal(ctx.body.active, false);
    assert.equal(ctx.body.sortOrder, 4);
    assert.equal(ctx.body.name, 'Drinks');

    const update = calls.find(([name, uid]) => name === 'update' && uid === UID);
    assert.deepEqual(update[2].data, { active: false, sortOrder: 4 });
    const audit = calls.find(([name, uid]) => name === 'audit' && uid.startsWith('api::audit-log'));
    assert.equal(audit[2].data.action, 'category.update');
    assert.equal(audit[2].data.entityId, 'c1');
    assert.match(audit[2].data.summary, /active=false, sortOrder=4/);
    assert.match(audit[2].data.summary, /manager@example\.com/);
  });
});

test('category settings update rejects invalid values', async () => {
  const categories = [
    { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
  ];
  const errorFor = async (body) => {
    const ctx = { params: { id: 'c1' }, request: { body } };
    await categoryController.manageCategoryUpdate(ctx);
    assert.equal(ctx.status, 400);
    return ctx.body.error.details[0].field;
  };

  await withStrapi(makeStrapi(categories, []), async () => {
    assert.equal(await errorFor({ active: 'false' }), 'active');
    assert.equal(await errorFor({ sortOrder: -1 }), 'sortOrder');
    assert.equal(await errorFor({ name: 'ignored' }), 'active');
  });
});
