exports.up = async (knex) => {
  if (!(await knex.schema.hasTable('submissions'))) return;

  const hasFormType = await knex.schema.hasColumn('submissions', 'form_type');
  const hasSubmittedAt = await knex.schema.hasColumn('submissions', 'submitted_at');
  const hasStoreLocation = await knex.schema.hasColumn('submissions', 'store_location');
  const hasFieldValues = await knex.schema.hasColumn('submissions', 'field_values');

  if (!hasFormType || !hasSubmittedAt || !hasStoreLocation || !hasFieldValues) {
    await knex.schema.alterTable('submissions', (table) => {
      if (!hasFormType) table.string('form_type', 80);
      if (!hasSubmittedAt) table.datetime('submitted_at');
      if (!hasStoreLocation) table.string('store_location', 100);
      if (!hasFieldValues) table.jsonb('field_values');
    });
  }
};

exports.down = async (knex) => {
  if (!(await knex.schema.hasTable('submissions'))) return;

  await knex.schema.alterTable('submissions', (table) => {
    table.dropColumn('field_values');
    table.dropColumn('store_location');
    table.dropColumn('submitted_at');
    table.dropColumn('form_type');
  });
};
