exports.up = async (knex) => {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS demand_groups_normalized_name_trgm_idx
    ON product_demand_groups USING gin (normalized_name gin_trgm_ops)
  `);
};

exports.down = async (knex) => {
  await knex.raw('DROP INDEX IF EXISTS demand_groups_normalized_name_trgm_idx');
};
