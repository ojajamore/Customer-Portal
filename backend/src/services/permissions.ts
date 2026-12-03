import { randomUUID } from 'node:crypto';

const MANAGER_ACTIONS = [
  'plugin::users-permissions.auth.local',
  'plugin::users-permissions.user.me',
  'api::submission.submission.manageOptions',
  'api::submission.submission.exportReport',
  'api::submission.submission.analyticsOverview',
  'api::submission.submission.productsAnalytics',
  'api::submission.submission.feedbackAnalytics',
  'api::submission.submission.manageList',
  'api::submission.submission.manageDetail',
  'api::submission.submission.manageStatus',
  'api::submission.submission.managePriority',
  'api::submission.submission.manageSpam',
  'api::submission.submission.manageNote',
  'api::submission.submission.manageDelete',
  'api::submission-image.submission-image.stream',
  'api::submission-image.submission-image.remove',
  'api::product-category.product-category.manageCategories',
  'api::product-category.product-category.manageCategorySettings',
  'api::product-category.product-category.manageCategoryUpdate',
  'api::product-category.product-category.manageCategoryCreate',
  'api::product-category.product-category.manageCategoryDelete',
  'api::audit-log.audit-log.manageList',
  'api::product-demand-group.product-demand-group.manageList',
  'api::product-demand-group.product-demand-group.manageCreate',
  'api::product-demand-group.product-demand-group.manageUpdate',
  'api::product-demand-group.product-demand-group.manageMerge',
  'api::product-demand-group.product-demand-group.manageSubmissions',
  'api::product-demand-group.product-demand-group.manageSplit',
  'api::match-suggestion.match-suggestion.manageList',
  'api::match-suggestion.match-suggestion.manageConfirm',
  'api::match-suggestion.match-suggestion.manageReject',
  'api::match-suggestion.match-suggestion.manageCreateGroup',
];

const PUBLIC_ACTIONS = ['plugin::users-permissions.auth.callback'];

const ensureRole = async (knex: any, values: Record<string, any>) => {
  const existing = await knex('up_roles').where({ name: values.name }).first();
  if (existing) return existing.id;

  const now = new Date();
  const [row] = await knex('up_roles')
    .insert({
      document_id: randomUUID(),
      name: values.name,
      description: values.description,
      type: values.type,
      created_at: now,
      updated_at: now,
    })
    .returning('id');
  return row.id;
};

const ensurePermission = async (knex: any, action: string) => {
  const existing = await knex('up_permissions').where({ action }).first();
  if (existing) return existing.id;

  const now = new Date();
  const [row] = await knex('up_permissions')
    .insert({
      document_id: randomUUID(),
      action,
      created_at: now,
      updated_at: now,
    })
    .returning('id');
  return row.id;
};

const grant = async (knex: any, roleId: number, actions: string[]) => {
  await knex('up_permissions_role_lnk').where({ role_id: roleId }).del();
  for (const [index, action] of actions.entries()) {
    const permissionId = await ensurePermission(knex, action);
    await knex('up_permissions_role_lnk').insert({
      permission_id: permissionId,
      role_id: roleId,
      permission_ord: index,
    });
  }
};

export const applyPermissions = async (app: any): Promise<void> => {
  const knex = app.db.connection;
  const managerId = await ensureRole(knex, {
    name: 'Manager',
    description: 'Dashboard manager',
    type: 'manager',
  });
  const publicRole = await knex('up_roles').where({ type: 'public' }).first();

  await grant(knex, managerId, MANAGER_ACTIONS);
  if (publicRole) await grant(knex, publicRole.id, PUBLIC_ACTIONS);

  app.log.info('registered manager permissions and public hardening');
};

export default { applyPermissions };
