exports.up = async (knex) => {
  await knex.schema.alterTable('submissions', (table) => {
    table.index(['status'], 'submissions_status_idx');
    table.index(['type'], 'submissions_type_idx');
    table.index(['priority'], 'submissions_priority_idx');
    table.index(['created_at'], 'submissions_created_at_idx');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('submissions', (table) => {
    table.dropIndex(['status'], 'submissions_status_idx');
    table.dropIndex(['type'], 'submissions_type_idx');
    table.dropIndex(['priority'], 'submissions_priority_idx');
    table.dropIndex(['created_at'], 'submissions_created_at_idx');
  });
};
