const categories = [
  'Cosmetics',
  'Household and Cleaning',
  'Tissues',
  'Toiletries and Dishwashing',
  'Baby Care Products',
  'Appliances',
  'Perfumes',
  'Spices and Condiment',
  'Beer',
  'Assorted Malt Drink',
  'Tiger Nut',
  'Ice Cream',
  'Farm Market',
  'Yoghurt',
  'Water and Drinks',
  'Wine and Liquor',
  'Drinks and Juice',
  'Soft Drinks',
  'Beverages',
  'Breakfast and Cereal',
  'Nuts and Chips',
  'Biscuits',
  'Bakery',
].map((name, index) => ({
  name,
  slug: name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  sortOrder: index + 1,
  documentId: `00000000-0000-4000-8000-${String(index + 1001).padStart(12, '0')}`,
}));

exports.up = async (knex) => {
  for (const category of categories) {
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
  }

  await knex('product_categories')
    .whereNotIn('slug', categories.map((category) => category.slug))
    .update({ active: false, updated_at: knex.fn.now() });
};

exports.down = async (knex) => {
  await knex('product_categories')
    .whereIn('slug', categories.map((category) => category.slug))
    .del();
};
