// Replace the pilot category taxonomy with the business-manager group list.
// Existing rows are matched by slug so their documentId (used by the API) is preserved.
const categories = [
  'Groceries',
  'Cosmetics',
  'Toiletries',
  'Household & Electronics',
  'Drinks',
  'Liquor & Wine',
  'Apparel & Accessories',
  'Baby Care and Toys',
  'Stationery',
  'Butchery & Farm Market',
  'Bakery',
  'Reduced To Clear & FOC',
  'Pet',
  'Hampers',
].map((name, index) => ({
  name,
  slug: name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  sortOrder: index + 1,
  documentId: `00000000-0000-4000-8000-${String(index + 2001).padStart(12, '0')}`,
}));

// Category list that was active before this migration (for a scoped rollback).
const previousCategories = [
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
  'Other',
].map((name, index) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));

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

  // Keep old rows for historical submissions; just hide them from the form.
  await knex('product_categories')
    .whereNotIn('slug', categories.map((category) => category.slug))
    .update({ active: false, updated_at: knex.fn.now() });
};

exports.down = async (knex) => {
  await knex('product_categories')
    .whereIn('slug', previousCategories)
    .update({ active: true, updated_at: knex.fn.now() });

  const bmOnlySlugs = categories
    .map((category) => category.slug)
    .filter((slug) => !previousCategories.includes(slug));

  await knex('product_categories')
    .whereIn('slug', bmOnlySlugs)
    .update({ active: false, updated_at: knex.fn.now() });
};
