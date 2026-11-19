exports.up = async (knex) => {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS submissions_category_idx
    ON submissions_category_lnk (product_category_id)
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS submissions_branch_idx
    ON submissions_branch_lnk (branch_id)
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS submissions_demand_group_idx
    ON submissions_demand_group_lnk (product_demand_group_id)
  `);
  await knex.schema.alterTable('submissions', (table) => {
    table.index(['is_spam'], 'submissions_is_spam_idx');
    table.index(['match_processed_at'], 'submissions_match_processed_at_idx');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('submissions', (table) => {
    table.dropIndex(['is_spam'], 'submissions_is_spam_idx');
    table.dropIndex(['match_processed_at'], 'submissions_match_processed_at_idx');
  });
  await knex.raw('DROP INDEX IF EXISTS submissions_demand_group_idx');
  await knex.raw('DROP INDEX IF EXISTS submissions_branch_idx');
  await knex.raw('DROP INDEX IF EXISTS submissions_category_idx');
};
