export const recordAudit = async (
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  user?: any,
): Promise<void> => {
  const actor = String(user?.email ?? user?.username ?? user?.id ?? 'manager').slice(0, 120);
  await strapi.documents('api::audit-log.audit-log').create({
    data: {
      action,
      entityType,
      entityId,
      summary: `${summary} (${actor})`.slice(0, 2000),
    },
  });
};

export default { recordAudit };
