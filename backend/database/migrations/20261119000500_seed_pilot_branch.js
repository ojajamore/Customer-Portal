exports.up = async (knex) => {
  await knex('branches')
    .insert({
      document_id: '11111111-1111-4111-8111-111111111111',
      name: 'Pilot Branch',
      code: 'PILOT',
      active: true,
      created_at: knex.fn.now(),
      updated_at: knex.fn.now(),
      published_at: knex.fn.now(),
      locale: 'en',
    })
    .onConflict('code')
    .ignore();
};

exports.down = async (knex) => {
  await knex('branches').where({ code: 'PILOT' }).del();
};
