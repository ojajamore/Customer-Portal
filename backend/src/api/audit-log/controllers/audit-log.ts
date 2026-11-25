import { ApiError, errorBody, toApiError } from '../../../services/errors';
import { boundary } from '../../../services/reports';

const UID = 'api::audit-log.audit-log';
const PAGE_SIZE = 200;

const actorFromSummary = (summary: unknown): string | undefined =>
  String(summary ?? '').match(/\(([^()]+)\)\s*$/)?.[1];

const present = (row: any) => ({
  id: row.documentId,
  action: row.action,
  entityType: row.entityType,
  entityId: row.entityId,
  summary: row.summary,
  createdAt: row.createdAt,
  actorLabel: actorFromSummary(row.summary),
});

export default {
  async manageList(ctx: any) {
    try {
      const query = ctx.query ?? {};
      const from = boundary('dateFrom', query.dateFrom, false);
      const to = boundary('dateTo', query.dateTo, true);
      if (from && to && Date.parse(from) > Date.parse(to)) {
        throw new ApiError(400, 'INVALID_RANGE', 'dateTo must be after dateFrom');
      }

      const createdAt: Record<string, string> = {};
      if (from) createdAt.$gte = from;
      if (to) createdAt.$lte = to;
      const filters: Record<string, any> = {};
      if (query.action) filters.action = String(query.action);
      if (query.actor) filters.summary = { $contains: String(query.actor) };
      if (Object.keys(createdAt).length) filters.createdAt = createdAt;

      const rows: any[] = await strapi.documents(UID).findMany({
        filters,
        sort: 'createdAt:desc',
        limit: PAGE_SIZE,
      });
      const total = await strapi.documents(UID).count({ filters });
      ctx.body = {
        data: rows.map(present),
        meta: { total, limit: PAGE_SIZE },
      };
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },
};
