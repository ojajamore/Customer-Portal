exports.up = async (knex) => {
  await knex.raw(`
    ALTER TABLE status_histories
    ADD COLUMN IF NOT EXISTS actor_label varchar(120)
  `);
  await knex.raw(`
    ALTER TABLE management_notes
    ADD COLUMN IF NOT EXISTS author_label varchar(120)
  `);
};

exports.down = async (knex) => {
  await knex.raw('ALTER TABLE management_notes DROP COLUMN IF EXISTS author_label');
  await knex.raw('ALTER TABLE status_histories DROP COLUMN IF EXISTS actor_label');
};
