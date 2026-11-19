exports.up = async (knex) => {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS match_suggestions_status_idx
    ON match_suggestions (status)
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS match_suggestions_submission_idx
    ON match_suggestions_submission_lnk (submission_id)
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS status_histories_submission_idx
    ON status_histories_submission_lnk (submission_id)
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS status_histories_created_at_idx
    ON status_histories (created_at)
  `);
};

exports.down = async (knex) => {
  await knex.raw('DROP INDEX IF EXISTS status_histories_created_at_idx');
  await knex.raw('DROP INDEX IF EXISTS status_histories_submission_idx');
  await knex.raw('DROP INDEX IF EXISTS match_suggestions_submission_idx');
  await knex.raw('DROP INDEX IF EXISTS match_suggestions_status_idx');
};
