// Seed the normalised business-manager product catalogue as active demand groups.
// The data file lives under database/imports, which is copied into the runtime image.
const products = require('../imports/bm-products.json');

const IMPORT_NOTE = 'bm-catalogue-2026-12-07';
const CHUNK = 400;

const chunks = (items, size) => {
  const result = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
};

const slugify = (name) =>
  name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

exports.up = async (knex) => {
  const now = () => knex.fn.now();

  // De-duplicate on the same key the matcher uses. createDemandGroup() does not
  // check for existing rows, so the seed must do it explicitly.
  const unique = [];
  const seen = new Set();
  for (const product of products) {
    const normalizedName = String(product.normalizedName || '').trim().slice(0, 120);
    const canonicalName = String(product.canonicalName || '').trim().slice(0, 120);
    if (!normalizedName || !canonicalName || seen.has(normalizedName)) continue;
    seen.add(normalizedName);
    unique.push({ canonicalName, normalizedName, category: product.category });
  }

  const allKeys = unique.map((product) => product.normalizedName);

  // Skip rows already present (makes a partial re-run safe).
  const existing = new Set();
  for (const keys of chunks(allKeys, CHUNK)) {
    const rows = await knex('product_demand_groups').whereIn('normalized_name', keys).select('normalized_name');
    for (const row of rows) existing.add(row.normalized_name);
  }

  const toInsert = unique.filter((product) => !existing.has(product.normalizedName));
  const categorySlugs = [...new Set(unique.map((product) => slugify(String(product.category || ''))))].filter(Boolean);

  const categoryRows = await knex('product_categories').whereIn('slug', categorySlugs).select('id', 'slug');
  const categoryIds = new Map(categoryRows.map((row) => [row.slug, row.id]));

  let index = existing.size;
  for (const batch of chunks(toInsert, CHUNK)) {
    const rows = batch.map((product) => {
      index += 1;
      return {
        document_id: `00000000-0000-4000-8000-${String(index + 3001).padStart(12, '0')}`,
        canonical_name: product.canonicalName,
        normalized_name: product.normalizedName,
        brand: null,
        status: 'active',
        notes: IMPORT_NOTE,
        locale: 'en',
        created_at: now(),
        updated_at: now(),
        published_at: now(),
      };
    });
    const returned = await knex('product_demand_groups').insert(rows).returning('id');
    // Knex returns objects on PostgreSQL; tolerate plain ids too.
    const ids = returned.map((row) => (row && typeof row === 'object' ? row.id : row));
    // Category links are added below from the normalized-name lookup, so the
    // returned ids are only used to keep the insert order deterministic.
    if (ids.length !== rows.length) throw new Error('demand group insert returned an unexpected row count');
  }

  // Link every seeded group (including any that already existed) to its category.
  const groupRows = [];
  for (const keys of chunks(allKeys, CHUNK)) {
    groupRows.push(...(await knex('product_demand_groups').whereIn('normalized_name', keys).select('id', 'normalized_name')));
  }
  const groupIds = new Map(groupRows.map((row) => [row.normalized_name, row.id]));

  const links = [];
  for (const product of unique) {
    const groupId = groupIds.get(product.normalizedName);
    const categoryId = categoryIds.get(slugify(String(product.category || '')));
    if (groupId && categoryId) {
      links.push({ product_demand_group_id: groupId, product_category_id: categoryId });
    }
  }
  for (const batch of chunks(links, CHUNK)) {
    await knex('product_demand_groups_category_lnk')
      .insert(batch)
      .onConflict(['product_demand_group_id', 'product_category_id'])
      .ignore();
  }

  // Existing product submissions were already marked as matched before any
  // groups existed. Clear that flag once so the running cron re-checks them.
  await knex('submissions')
    .whereIn('type', ['missing_product', 'product_suggestion'])
    .whereNotNull('normalized_name')
    .update({ match_processed_at: null, updated_at: now() });
};

exports.down = async (knex) => {
  // Link rows are removed by the FK cascade when the groups are deleted.
  await knex('product_demand_groups').where('notes', IMPORT_NOTE).del();
};
