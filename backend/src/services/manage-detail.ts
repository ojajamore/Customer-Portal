import { getContract } from './contract';
import { ApiError } from './errors';
import { deleteSubmissionsByDocumentIds } from './retention';
import { assertTransition } from './status';
import { ValidationError } from './validation';

const SUBMISSION_UID = 'api::submission.submission';

const invalid = (field: string, message: string): never => {
  throw new ValidationError([{ field, rule: 'unknown', message }]);
};

const actorLabel = (user: any): string =>
  String(user?.email ?? user?.username ?? user?.id ?? 'manager').slice(0, 120);

const findSubmission = async (documentId: string): Promise<any> => {
  const submission: any = await strapi.documents(SUBMISSION_UID).findOne({
    documentId,
    fields: ['documentId', 'reference', 'status', 'priority', 'isSpam'],
  });
  if (!submission) throw new ApiError(404, 'NOT_FOUND', 'Submission not found');
  return submission;
};

const audit = async (
  action: string,
  documentId: string,
  summary: string,
  user: any,
): Promise<void> => {
  await strapi.documents('api::audit-log.audit-log').create({
    data: {
      action,
      entityType: SUBMISSION_UID,
      entityId: documentId,
      summary: `${summary} (${actorLabel(user)})`,
    },
  });
};

export const getSubmissionDetail = async (documentId: string): Promise<Record<string, any>> => {
  const submission: any = await strapi.documents(SUBMISSION_UID).findOne({
    documentId,
    fields: [
      'documentId',
      'reference',
      'clientRequestId',
      'type',
      'formType',
      'submittedAt',
      'storeLocation',
      'fieldValues',
      'productName',
      'brand',
      'description',
      'purchaseFrequency',
      'rating',
      'feedbackCategory',
      'comments',
      'status',
      'priority',
      'isSpam',
      'alert',
      'source',
      'normalizedName',
      'matchProcessedAt',
      'createdAt',
      'updatedAt',
    ],
    populate: ['category', 'demandGroup'],
  });
  if (!submission) throw new ApiError(404, 'NOT_FOUND', 'Submission not found');

  const images: any[] = await strapi
    .documents('api::submission-image.submission-image')
    .findMany({
      filters: { submission: { documentId }, removedAt: { $null: true } },
      fields: ['documentId', 'mimeType', 'sizeBytes', 'width', 'height', 'createdAt'],
      sort: 'createdAt:asc',
    });
  const history: any[] = await strapi.documents('api::status-history.status-history').findMany({
    filters: { submission: { documentId } },
    fields: ['fromStatus', 'toStatus', 'reason', 'actorLabel', 'createdAt'],
    populate: ['changedBy'],
    sort: 'createdAt:desc',
  });
  const notes: any[] = await strapi.documents('api::management-note.management-note').findMany({
    filters: { submission: { documentId } },
    fields: ['body', 'authorLabel', 'createdAt'],
    populate: ['author'],
    sort: 'createdAt:desc',
  });

  return {
    id: submission.documentId,
    documentId: submission.documentId,
    reference: submission.reference,
    clientRequestId: submission.clientRequestId,
    type: submission.type,
    formType: submission.formType ?? submission.type ?? null,
    submittedAt: submission.submittedAt ?? submission.createdAt,
    storeLocation: submission.storeLocation ?? null,
    fieldValues: submission.fieldValues ?? null,
    productName: submission.productName ?? null,
    brand: submission.brand ?? null,
    category: submission.category?.documentId ?? null,
    categoryName: submission.category?.name ?? null,
    demandGroup: submission.demandGroup?.documentId ?? null,
    description: submission.description ?? null,
    purchaseFrequency: submission.purchaseFrequency ?? null,
    rating: submission.rating ?? null,
    feedbackCategory: submission.feedbackCategory ?? null,
    comments: submission.comments ?? null,
    status: submission.status,
    priority: submission.priority,
    isSpam: Boolean(submission.isSpam),
    alert: Boolean(submission.alert),
    source: submission.source,
    normalizedName: submission.normalizedName ?? null,
    matchProcessedAt: submission.matchProcessedAt ?? null,
    createdAt: submission.createdAt,
    updatedAt: submission.updatedAt,
    images: images.map((image) => ({
      id: image.documentId,
      mimeType: image.mimeType,
      sizeBytes: image.sizeBytes,
      width: image.width,
      height: image.height,
      createdAt: image.createdAt,
    })),
    history: history.map((entry) => ({
      fromStatus: entry.fromStatus ?? null,
      toStatus: entry.toStatus,
      reason: entry.reason ?? null,
      actor:
        entry.changedBy?.email ??
        entry.changedBy?.username ??
        entry.actorLabel ??
        'Manager',
      createdAt: entry.createdAt,
    })),
    notes: notes.map((note) => ({
      id: note.documentId,
      body: note.body,
      author: note.author?.email ?? note.author?.username ?? note.authorLabel ?? 'Manager',
      createdAt: note.createdAt,
    })),
  };
};

export const changeSubmissionStatus = async (
  documentId: string,
  payload: Record<string, any>,
  user: any,
): Promise<Record<string, any>> => {
  const contract = getContract();
  const submission = await findSubmission(documentId);
  const toStatus = payload.toStatus ?? payload.status;
  assertTransition(submission.status, toStatus);
  const reason = payload.reason === undefined || payload.reason === null ? '' : String(payload.reason);
  if (reason.length > contract.limits.statusReason) invalid('reason', 'Reason is too long');

  await strapi.db.transaction(async () => {
    await strapi.db.query(SUBMISSION_UID).update({
      where: { documentId },
      data: { status: toStatus },
    });
    await strapi.documents('api::status-history.status-history').create({
      data: {
        submission: documentId,
        fromStatus: submission.status,
        toStatus,
        reason: reason || null,
        actorLabel: actorLabel(user),
      },
    });
    await audit('submission.status', documentId, `${submission.status} -> ${toStatus}`, user);
  });

  return getSubmissionDetail(documentId);
};

export const changeSubmissionPriority = async (
  documentId: string,
  payload: Record<string, any>,
  user: any,
): Promise<Record<string, any>> => {
  const contract = getContract();
  const submission = await findSubmission(documentId);
  const priority = payload.priority;
  if (!contract.enums.priority.includes(priority)) invalid('priority', 'Unknown priority');

  await strapi.db.transaction(async () => {
    await strapi.db.query(SUBMISSION_UID).update({ where: { documentId }, data: { priority } });
    await audit('submission.priority', documentId, `${submission.priority} -> ${priority}`, user);
  });

  return getSubmissionDetail(documentId);
};

export const setSubmissionSpam = async (
  documentId: string,
  payload: Record<string, any>,
  user: any,
): Promise<Record<string, any>> => {
  const submission = await findSubmission(documentId);
  const value = payload.isSpam;
  if (typeof value !== 'boolean') invalid('isSpam', 'isSpam must be true or false');

  await strapi.db.transaction(async () => {
    await strapi.db.query(SUBMISSION_UID).update({
      where: { documentId },
      data: { isSpam: value },
    });
    await audit('submission.spam', documentId, `isSpam=${value}`, user);
  });

  return getSubmissionDetail(documentId);
};

export const deleteSubmission = async (
  documentId: string,
  user: any,
): Promise<Record<string, any>> => {
  const submission = await findSubmission(documentId);

  await strapi.db.transaction(async ({ trx }) => {
    await deleteSubmissionsByDocumentIds(trx, [documentId]);
    await audit(
      'submission.delete',
      documentId,
      `deleted ${submission.reference ?? documentId}`,
      user,
    );
  });

  return { id: documentId, deleted: true };
};

export const addSubmissionNote = async (
  documentId: string,
  payload: Record<string, any>,
  user: any,
): Promise<Record<string, any>> => {
  const contract = getContract();
  await findSubmission(documentId);
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  if (!body) throw new ValidationError([{ field: 'body', rule: 'required', message: 'Enter a note' }]);
  if (body.length > contract.limits.notesBody) {
    throw new ValidationError([{ field: 'body', rule: 'maxLength', message: 'Note is too long' }]);
  }

  const note: any = await strapi.documents('api::management-note.management-note').create({
    data: { submission: documentId, body, authorLabel: actorLabel(user) },
  });

  return {
    id: note.documentId,
    body: note.body,
    author: note.authorLabel ?? actorLabel(user),
    createdAt: note.createdAt,
  };
};

export default {
  addSubmissionNote,
  changeSubmissionPriority,
  changeSubmissionStatus,
  deleteSubmission,
  getSubmissionDetail,
  setSubmissionSpam,
};
