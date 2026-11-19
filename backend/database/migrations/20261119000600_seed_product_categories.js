const categories = [
  { name: 'Fruit & Vegetables', slug: 'fruit-vegetables', sortOrder: 1 },
  { name: 'Bakery', slug: 'bakery', sortOrder: 2 },
  { name: 'Dairy & Eggs', slug: 'dairy-eggs', sortOrder: 3 },
  { name: 'Meat & Fish', slug: 'meat-fish', sortOrder: 4 },
  { name: 'Frozen Foods', slug: 'frozen-foods', sortOrder: 5 },
  { name: 'Pantry', slug: 'pantry', sortOrder: 6 },
  { name: 'Drinks', slug: 'drinks', sortOrder: 7 },
  { name: 'Household', slug: 'household', sortOrder: 8 },
  { name: 'Other', slug: 'other', sortOrder: 9 },
];

exports.up = async (knex) => {
  for (const [index, category] of categories.entries()) {
    await knex('product_categories')
      .insert({
        document_id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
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
      .ignore();
  }
};

exports.down = async (knex) => {
  await knex('product_categories')
    .whereIn('slug', categories.map((category) => category.slug))
    .del();
};
