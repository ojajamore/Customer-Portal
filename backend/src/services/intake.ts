import { enqueueUploadQuotaAlert } from './alerts';
import { getContract } from './contract';
import { cleanupImages, imageRecord, incomingBytes, processImages } from './images';
import { normalizeProductName } from './normalization';
import { nextReference } from './reference';
import { normalizeSource } from './source';
import { recordUploadBytes, type QuotaDecision } from './upload-quota';

type IntakeResult = {
  reference: string;
  createdAt: string;
  documentId: string;
  type: string;
  productName: string | null;
  brand: string | null;
  category: string | null;
  priority: string;
  alert: boolean;
  replayed: boolean;
};

const findExisting = async (clientRequestId: string): Promise<IntakeResult | null> => {
  const submissions: any[] = await strapi.documents('api::submission.submission').findMany({
    filters: { clientRequestId },
    fields: ['reference', 'createdAt'],
    limit: 1,
  });
  const submission = submissions[0];
  return submission
    ? {
        reference: submission.reference,
        createdAt: submission.createdAt,
        documentId: '',
        type: '',
        productName: null,
        brand: null,
        category: null,
        priority: '',
        alert: false,
        replayed: true,
      }
    : null;
};

const clientFields = (data: Record<string, any>, type: string): Record<string, any> => {
  const contract = getContract();
  const rule = contract.validation[type];
  const allowed = new Set<string>([
    ...contract.fields.shared,
    ...rule.required,
    ...rule.optional,
  ]);
  const payload: Record<string, any> = {};

  for (const field of allowed) {
    if (['website', 'src', 'images'].includes(field)) continue;
    if (data[field] !== undefined) payload[field] = data[field];
  }
  return payload;
};

const serverPriority = (data: Record<string, any>): { priority: string; alert: boolean } => {
  const contract = getContract();
  for (const rule of contract.priorityRules ?? []) {
    const matches = Object.entries(rule.when ?? {}).every(([field, expected]) =>
      Array.isArray(expected) ? expected.includes(data[field]) : data[field] === expected,
    );
    if (matches) return { priority: rule.priority, alert: true };
  }
  return { priority: contract.defaults.priority, alert: false };
};

const isDuplicate = (error: unknown): boolean => {
  const code = (error as { code?: string; original?: { code?: string } })?.code;
  const originalCode = (error as { original?: { code?: string } })?.original?.code;
  return code === '23505' || originalCode === '23505';
};

export const createSubmission = async (
  data: Record<string, any>,
  sourceInput: unknown,
  files: any[] = [],
): Promise<IntakeResult> => {
  const contract = getContract();
  const existing = await findExisting(data.clientRequestId);
  if (existing) return existing;

  const { priority, alert } = serverPriority(data);
  const bytes = incomingBytes(files);
  const images = await processImages(files);
  let quota: QuotaDecision | undefined;

  try {
    const result = await strapi.db.transaction(async ({ trx }) => {
      quota = await recordUploadBytes(trx, bytes);
      const reference = await nextReference(trx);
      const branches: any[] = await strapi.documents('api::branch.branch').findMany({
        filters: { active: true },
        sort: 'code:asc',
        fields: ['documentId'],
        limit: 1,
      });
      const branch = branches[0];

      const submission: any = await strapi.documents('api::submission.submission').create({
        data: {
          ...clientFields(data, data.type),
          reference,
          status: contract.defaults.status,
          priority,
          alert,
          branch: branch?.documentId,
          demandGroup: null,
          isSpam: false,
          source: normalizeSource(sourceInput ?? data.src),
          normalizedName: normalizeProductName(data.productName),
          matchProcessedAt: null,
        },
      });

      await strapi.documents('api::status-history.status-history').create({
        data: {
          submission: submission.documentId,
          fromStatus: null,
          toStatus: contract.defaults.status,
        },
      });

      for (const image of images) {
        await strapi.documents('api::submission-image.submission-image').create({
          data: imageRecord(image, submission.documentId),
        });
      }

      return {
        reference: submission.reference,
        createdAt: submission.createdAt,
        documentId: submission.documentId,
        type: data.type,
        productName: data.productName ?? null,
        brand: data.brand ?? null,
        category: data.category ?? null,
        priority,
        alert,
        replayed: false,
      };
    });
    if (quota?.shouldAlert) {
      void enqueueUploadQuotaAlert({
        totalBytes: quota.total,
        thresholdBytes: quota.threshold,
        capBytes: quota.cap,
      });
    }
    return result;
  } catch (error) {
    if (isDuplicate(error)) {
      const raced = await findExisting(data.clientRequestId);
      if (raced) {
        await cleanupImages(images);
        return raced;
      }
    }
    await cleanupImages(images);
    throw error;
  }
};

export default { createSubmission };
