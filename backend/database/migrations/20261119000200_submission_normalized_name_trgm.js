exports.up = async (knex) => {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS submissions_normalized_name_trgm_idx
    ON submissions USING GIN (normalized_name gin_trgm_ops)
  `);
};

exports.down = async (knex) => {
  await knex.raw('DROP INDEX IF EXISTS submissions_normalized_name_trgm_idx');
};
