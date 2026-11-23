import { assertTransition } from '../services/status';

const SUBMISSION_UID = 'api::submission.submission';
const HISTORY_UID = 'api::status-history.status-history';

export const statusHistoryMiddleware = async (ctx: any, next: any) => {
  if (ctx.uid !== SUBMISSION_UID || ctx.action !== 'update') return next();

  const toStatus = ctx.params?.data?.status;
  if (toStatus === undefined) return next();

  const before: any[] = await strapi.documents(SUBMISSION_UID).findMany({
    filters: { documentId: ctx.params.documentId },
    fields: ['status'],
    limit: 1,
  });
  const fromStatus = before[0]?.status ?? null;
  if (fromStatus === toStatus) return next();

  assertTransition(fromStatus, toStatus);
  const result = await next();

  const request = strapi.requestContext.get();
  const user = request?.state?.user;
  const fromAdmin = request?.request?.url?.startsWith('/admin');
  const changedBy = fromAdmin ? user?.id : undefined;
  await strapi.documents(HISTORY_UID).create({
    data: {
      submission: ctx.params.documentId,
      fromStatus,
      toStatus,
      changedBy,
      actorLabel: user ? String(user.email ?? user.username ?? user.id).slice(0, 120) : null,
    },
  });

  return result;
};

export default statusHistoryMiddleware;
