const category = {
  name: 'Other',
  slug: 'other',
  sortOrder: 24,
  documentId: '00000000-0000-4000-8000-000000001024',
};

exports.up = async (knex) => {
  await knex('product_categories')
    .insert({
      document_id: category.documentId,
      name: category.name,
      slug: category.slug,
      sort_order: category.sortOrder,
      active: true,
      created_at: knex.fn.now(),
      updated_at: knex.fn.now(),
      published_at: knex.fn.now(),
      locale: 'en',
    })
    .onConflict('slug')
    .merge({
      name: category.name,
      sort_order: category.sortOrder,
      active: true,
      updated_at: knex.fn.now(),
      published_at: knex.fn.now(),
    });
};

exports.down = async (knex) => {
  await knex('product_categories').where({ slug: category.slug }).del();
};
