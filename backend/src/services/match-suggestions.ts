import { createDemandGroup } from './demand-groups';
import { ApiError } from './errors';
import { ValidationError } from './validation';

const UID = 'api::match-suggestion.match-suggestion';
const SUBMISSION_UID = 'api::submission.submission';
const GROUP_UID = 'api::product-demand-group.product-demand-group';
const AUDIT_UID = 'api::audit-log.audit-log';
const STATUSES = ['suggested', 'confirmed', 'rejected'];

const parseInteger = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : fallback;
};

const invalid = (field: string, value: unknown): never => {
  throw new ValidationError([
    { field, rule: 'unknown', message: `Invalid ${field}: ${String(value)}` },
  ]);
};

const actorLabel = (user?: any): string =>
  user?.email ?? user?.username ?? String(user?.id ?? 'manager');

const findSuggestion = async (documentId: string): Promise<any> => {
  const suggestion: any = await strapi.documents(UID).findOne({
    documentId,
    populate: {
      submission: {
        fields: ['documentId', 'reference', 'isSpam', 'productName', 'brand', 'normalizedName'],
        populate: { category: { fields: ['documentId', 'name'] } },
      },
      demandGroup: { fields: ['documentId', 'canonicalName', 'status'] },
    },
  });
  if (!suggestion) throw new ApiError(404, 'NOT_FOUND', 'Match suggestion not found');
  return suggestion;
};

const fromRow = (row: any): Record<string, any> => ({
  id: row.documentId ?? row.document_id,
  documentId: row.documentId ?? row.document_id,
  status: row.status,
  score: Number(row.score ?? 0),
  submission: {
    documentId: row.submission?.documentId ?? row.submission?.document_id ?? null,
    reference: row.submission?.reference ?? null,
    productName: row.submission?.productName ?? row.submission?.product_name ?? null,
    brand: row.submission?.brand ?? null,
    normalizedName:
      row.submission?.normalizedName ?? row.submission?.normalized_name ?? null,
  },
  demandGroup: {
    documentId: row.demandGroup?.documentId ?? row.demandGroup?.document_id ?? null,
    canonicalName: row.demandGroup?.canonicalName ?? row.demandGroup?.canonical_name ?? null,
    normalizedName:
      row.demandGroup?.normalizedName ?? row.demandGroup?.normalized_name ?? null,
    brand: row.demandGroup?.brand ?? null,
    status: row.demandGroup?.status ?? null,
  },
  comparedText: {
    submission: row.submission?.productName ?? row.submission?.product_name ?? null,
    demandGroup: row.demandGroup?.canonicalName ?? row.demandGroup?.canonical_name ?? null,
    submissionNormalized:
      row.submission?.normalizedName ?? row.submission?.normalized_name ?? null,
    demandGroupNormalized:
      row.demandGroup?.normalizedName ?? row.demandGroup?.normalized_name ?? null,
  },
  reviewedBy: row.reviewedBy ?? row.reviewed_by ?? null,
  reviewedAt: row.reviewedAt ?? row.reviewed_at ?? null,
  createdAt: row.createdAt ?? row.created_at ?? null,
});

export const listMatchSuggestions = async (
  query: Record<string, any> = {},
): Promise<{ data: Record<string, any>[]; meta: Record<string, number> }> => {
  const status = query.status === undefined ? 'suggested' : query.status;
  if (!STATUSES.includes(status)) invalid('status', status);

  const page = Math.max(1, parseInteger(query.page, 1));
  const pageSize = Math.min(100, Math.max(1, parseInteger(query.pageSize, 25)));
  const filters = { status };

  const [rows, total] = await Promise.all([
    strapi.documents(UID).findMany({
      filters,
      fields: ['documentId', 'score', 'status', 'reviewedBy', 'reviewedAt', 'createdAt'],
      populate: {
        submission: {
          fields: ['documentId', 'reference', 'productName', 'brand', 'normalizedName'],
        },
        demandGroup: {
          fields: ['documentId', 'canonicalName', 'normalizedName', 'brand', 'status'],
        },
      },
      sort: ['score:desc', 'createdAt:desc'],
      limit: pageSize,
      offset: (page - 1) * pageSize,
    }),
    strapi.documents(UID).count({ filters }),
  ]);

  return {
    data: rows.map(fromRow),
    meta: { page, pageSize, total: Number(total) },
  };
};

export const confirmMatchSuggestion = async (
  documentId: string,
  user?: any,
): Promise<Record<string, any>> => {
  const suggestion = await findSuggestion(documentId);
  if (suggestion.status === 'confirmed') return fromRow(suggestion);
  if (suggestion.status === 'rejected') invalid('status', suggestion.status);

  const submission = suggestion.submission;
  const demandGroup = suggestion.demandGroup;
  if (!submission?.documentId) throw new ApiError(404, 'NOT_FOUND', 'Submission not found');
  if (!demandGroup?.documentId) throw new ApiError(404, 'NOT_FOUND', 'Demand group not found');
  if (demandGroup.status !== 'active') invalid('demandGroup', demandGroup.status);

  const actor = actorLabel(user);
  await strapi.db.transaction(async () => {
    await strapi.documents(SUBMISSION_UID).update({
      documentId: submission.documentId,
      data: { demandGroup: demandGroup.documentId } as any,
    });
    await strapi.documents(UID).update({
      documentId,
      data: {
        status: 'confirmed',
        reviewedBy: actor,
        reviewedAt: new Date().toISOString(),
      } as any,
    });
    await strapi.documents(AUDIT_UID).create({
      data: {
        action: 'matchSuggestion.confirm',
        entityType: UID,
        entityId: documentId,
        summary: `Confirmed ${submission.reference ?? submission.documentId} into ${demandGroup.canonicalName ?? demandGroup.documentId} (${actor})`,
      },
    });
  });

  return fromRow(await findSuggestion(documentId));
};

export const rejectMatchSuggestion = async (
  documentId: string,
  user?: any,
): Promise<Record<string, any>> => {
  const suggestion = await findSuggestion(documentId);
  if (suggestion.status === 'rejected') return fromRow(suggestion);
  if (suggestion.status === 'confirmed') invalid('status', suggestion.status);

  const submission = suggestion.submission;
  const demandGroup = suggestion.demandGroup;
  const actor = actorLabel(user);
  await strapi.db.transaction(async () => {
    await strapi.documents(UID).update({
      documentId,
      data: {
        status: 'rejected',
        reviewedBy: actor,
        reviewedAt: new Date().toISOString(),
      } as any,
    });
    await strapi.documents(AUDIT_UID).create({
      data: {
        action: 'matchSuggestion.reject',
        entityType: UID,
        entityId: documentId,
        summary: `Rejected ${submission?.reference ?? submission?.documentId ?? documentId} against ${demandGroup?.canonicalName ?? demandGroup?.documentId ?? documentId} (${actor})`,
      },
    });
  });

  return fromRow(await findSuggestion(documentId));
};

export const createGroupFromSuggestion = async (
  documentId: string,
  input: Record<string, any> = {},
  user?: any,
): Promise<Record<string, any>> => {
  const suggestion = await findSuggestion(documentId);
  if (suggestion.status === 'confirmed') return fromRow(suggestion);
  if (suggestion.status === 'rejected') invalid('status', suggestion.status);

  const submission = suggestion.submission;
  if (!submission?.documentId) throw new ApiError(404, 'NOT_FOUND', 'Submission not found');
  const actor = actorLabel(user);

  const groupData = {
    canonicalName: input.canonicalName ?? submission.productName ?? submission.normalizedName,
    brand: input.brand ?? submission.brand,
    category: input.category ?? submission.category?.documentId ?? submission.category,
  };

  let group!: Record<string, any>;
  await strapi.db.transaction(async () => {
    group = await createDemandGroup(groupData);
    const groupId = group.id as string;
    await strapi.documents(SUBMISSION_UID).update({
      documentId: submission.documentId,
      data: { demandGroup: groupId } as any,
    });
    await strapi.documents(UID).update({
      documentId,
      data: {
        status: 'confirmed',
        demandGroup: groupId,
        reviewedBy: actor,
        reviewedAt: new Date().toISOString(),
      } as any,
    });
    await strapi.documents(AUDIT_UID).create({
      data: {
        action: 'matchSuggestion.createGroup',
        entityType: GROUP_UID,
        entityId: groupId,
        summary: `Created ${group.canonicalName ?? groupId} for ${submission.reference ?? submission.documentId} (${actor})`,
      },
    });
  });

  return fromRow(await findSuggestion(documentId));
};

export default {
  confirmMatchSuggestion,
  createGroupFromSuggestion,
  listMatchSuggestions,
  rejectMatchSuggestion,
};
