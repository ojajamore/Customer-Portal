import assert from 'node:assert/strict';
import test from 'node:test';
import categoryModule from '../dist/src/api/product-category/controllers/product-category.js';

const categoryController = categoryModule.default;

const UID = 'api::product-category.product-category';
const SUBMISSION_UID = 'api::submission.submission';
const DEMAND_GROUP_UID = 'api::product-demand-group.product-demand-group';
const AUDIT_UID = 'api::audit-log.audit-log';

const relationDocuments = (uid, rows, calls) => ({
  async findMany(args) {
    calls.push(['findMany', uid, args]);
    const documentId = args?.filters?.category?.documentId;
    return rows.filter((row) => row.category?.documentId === documentId).slice(0, args?.limit);
  },
});

const makeStrapi = ({ categories = [], submissions = [], groups = [], calls = [] } = {}) => ({
  documents(uid) {
    if (uid === UID) {
      return {
        async findMany(args = {}) {
          calls.push(['findMany', uid, args]);
          let items = [...categories];
          if (args.filters?.slug !== undefined) {
            items = items.filter((category) => category.slug === args.filters.slug);
          }
          if (typeof args.filters?.active === 'boolean') {
            items = items.filter((category) => Boolean(category.active) === args.filters.active);
          }
          if (args.sort === 'sortOrder:asc') {
            items.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
          }
          if (args.limit !== undefined) items = items.slice(0, args.limit);
          return items.map((category) => ({ ...category }));
        },
        async findOne(args) {
          calls.push(['findOne', uid, args]);
          const category = categories.find((item) => item.documentId === args.documentId);
          return category ? { ...category } : null;
        },
        async update(args) {
          calls.push(['update', uid, args]);
          const category = categories.find((item) => item.documentId === args.documentId);
          if (!category) return null;
          Object.assign(category, args.data);
          return { ...category };
        },
        async create(args) {
          calls.push(['create', uid, args]);
          const created = { documentId: `c${categories.length + 1}`, ...args.data };
          categories.push(created);
          return { ...created };
        },
        async delete(args) {
          calls.push(['delete', uid, args]);
          const index = categories.findIndex((item) => item.documentId === args.documentId);
          return index < 0 ? null : categories.splice(index, 1)[0];
        },
      };
    }
    if (uid === SUBMISSION_UID) return relationDocuments(uid, submissions, calls);
    if (uid === DEMAND_GROUP_UID) return relationDocuments(uid, groups, calls);
    if (uid === AUDIT_UID) {
      return {
        async create(args) {
          calls.push(['audit', uid, args]);
          return {};
        },
      };
    }
    throw new Error(`Unexpected uid ${uid}`);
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

test('category settings list includes inactive categories without caching', async () => {
  const calls = [];
  const headers = {};
  await withStrapi(
    makeStrapi({
      categories: [
        { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
        { documentId: 'c2', name: 'Other', slug: 'other', active: false, sortOrder: 9 },
      ],
      calls,
    }),
    async () => {
      const ctx = { set: (key, value) => { headers[key] = value; } };
      await categoryController.manageCategorySettings(ctx);
      assert.deepEqual(ctx.body.data, [
        { id: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
        { id: 'c2', name: 'Other', slug: 'other', active: false, sortOrder: 9 },
      ]);
      assert.deepEqual(calls[0][2], { sort: 'sortOrder:asc' });

      const publicCtx = { set: (key, value) => { headers[key] = value; } };
      await categoryController.list(publicCtx);
      assert.equal(headers['Cache-Control'], 'no-store');
    },
  );
});

test('category settings update changes only active and sortOrder and writes an audit entry', async () => {
  const calls = [];
  const categories = [
    { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
    { documentId: 'c2', name: 'Other', slug: 'other', active: true, sortOrder: 2 },
  ];
  await withStrapi(makeStrapi({ categories, calls }), async () => {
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
    const audit = calls.find(([name, uid]) => name === 'audit' && uid === AUDIT_UID);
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

  await withStrapi(makeStrapi({ categories }), async () => {
    assert.equal(await errorFor({ active: 'false' }), 'active');
    assert.equal(await errorFor({ sortOrder: -1 }), 'sortOrder');
    assert.equal(await errorFor({ name: 'ignored' }), 'active');
  });
});

test('category settings update keeps at least one active category', async () => {
  const calls = [];
  await withStrapi(
    makeStrapi({
      categories: [
        { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
        { documentId: 'c2', name: 'Other', slug: 'other', active: false, sortOrder: 2 },
      ],
      calls,
    }),
    async () => {
      const ctx = {
        params: { id: 'c1' },
        request: { body: { active: false } },
      };
      await categoryController.manageCategoryUpdate(ctx);
      assert.equal(ctx.status, 409);
      assert.equal(ctx.body.error.code, 'CATEGORY_LAST_ACTIVE');
      assert.equal(calls.some(([name]) => name === 'update'), false);
    },
  );
});

test('category create normalises the name, derives a slug and appends the sort order', async () => {
  const calls = [];
  await withStrapi(
    makeStrapi({
      categories: [
        { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
        { documentId: 'c2', name: 'Other', slug: 'other', active: true, sortOrder: 2 },
      ],
      calls,
    }),
    async () => {
      const ctx = {
        request: { body: { name: '  New   Category  ', active: false } },
        state: { user: { email: 'manager@example.com' } },
      };
      await categoryController.manageCategoryCreate(ctx);
      assert.equal(ctx.status, 201);
      assert.deepEqual(ctx.body, {
        id: 'c3',
        name: 'New Category',
        slug: 'new-category',
        active: false,
        sortOrder: 3,
      });

      const create = calls.find(([name, uid]) => name === 'create' && uid === UID);
      assert.deepEqual(create[2].data, {
        name: 'New Category',
        slug: 'new-category',
        active: false,
        sortOrder: 3,
      });
      const audit = calls.find(([name, uid]) => name === 'audit' && uid === AUDIT_UID);
      assert.equal(audit[2].data.action, 'category.create');
      assert.match(audit[2].data.summary, /slug=new-category/);
    },
  );
});

test('category create rejects duplicate and invalid names', async () => {
  await withStrapi(
    makeStrapi({
      categories: [
        { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
      ],
    }),
    async () => {
      const duplicate = { request: { body: { name: 'Drinks!' } } };
      await categoryController.manageCategoryCreate(duplicate);
      assert.equal(duplicate.status, 400);
      assert.equal(duplicate.body.error.details[0].field, 'slug');

      const invalidName = { request: { body: { name: '   ' } } };
      await categoryController.manageCategoryCreate(invalidName);
      assert.equal(invalidName.status, 400);
      assert.equal(invalidName.body.error.details[0].field, 'name');
    },
  );
});

test('category delete removes an unused category and writes an audit entry', async () => {
  const calls = [];
  const categories = [
    { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
    { documentId: 'c2', name: 'Other', slug: 'other', active: true, sortOrder: 2 },
  ];
  await withStrapi(makeStrapi({ categories, calls }), async () => {
    const ctx = { params: { id: 'c2' }, state: { user: { email: 'manager@example.com' } } };
    await categoryController.manageCategoryDelete(ctx);
    assert.deepEqual(ctx.body, { id: 'c2', deleted: true });
    assert.deepEqual(categories.map((category) => category.documentId), ['c1']);

    const remove = calls.find(([name, uid]) => name === 'delete' && uid === UID);
    assert.deepEqual(remove[2], { documentId: 'c2' });
    const audit = calls.find(([name, uid]) => name === 'audit' && uid === AUDIT_UID);
    assert.equal(audit[2].data.action, 'category.delete');
    assert.match(audit[2].data.summary, /manager@example\.com/);
  });
});

test('category delete blocks categories used by submissions or demand groups', async () => {
  const categories = [
    { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
    { documentId: 'c2', name: 'Other', slug: 'other', active: true, sortOrder: 2 },
  ];
  const calls = [];
  await withStrapi(
    makeStrapi({
      categories,
      submissions: [{ documentId: 's1', category: { documentId: 'c1' } }],
      groups: [{ documentId: 'g1', category: { documentId: 'c2' } }],
      calls,
    }),
    async () => {
      for (const id of ['c1', 'c2']) {
        const ctx = { params: { id } };
        await categoryController.manageCategoryDelete(ctx);
        assert.equal(ctx.status, 409);
        assert.equal(ctx.body.error.code, 'CATEGORY_IN_USE');
      }
      assert.equal(calls.some(([name]) => name === 'delete'), false);
    },
  );
});

test('category delete keeps at least one active category', async () => {
  const calls = [];
  await withStrapi(
    makeStrapi({
      categories: [
        { documentId: 'c1', name: 'Drinks', slug: 'drinks', active: true, sortOrder: 1 },
        { documentId: 'c2', name: 'Other', slug: 'other', active: false, sortOrder: 2 },
      ],
      calls,
    }),
    async () => {
      const ctx = { params: { id: 'c1' } };
      await categoryController.manageCategoryDelete(ctx);
      assert.equal(ctx.status, 409);
      assert.equal(ctx.body.error.code, 'CATEGORY_LAST_ACTIVE');
      assert.equal(calls.some(([name]) => name === 'delete'), false);
    },
  );
});
