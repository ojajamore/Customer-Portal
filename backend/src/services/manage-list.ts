import { getContract } from './contract';
import { ValidationError } from './validation';

const SORT_FIELDS = [
  'createdAt',
  'reference',
  'productName',
  'type',
  'status',
  'priority',
];

const parseInteger = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : fallback;
};

const parseBoolean = (field: string, value: unknown): boolean => {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  throw new ValidationError([
    { field, rule: 'unknown', message: `${field} must be true or false` },
  ]);
};

const invalid = (field: string, value: unknown): never => {
  throw new ValidationError([
    { field, rule: 'unknown', message: `Invalid ${field}: ${String(value)}` },
  ]);
};

const imageDocuments = async (): Promise<string[]> => {
  const rows: string[] = await strapi.db
    .connection('submission_images as i')
    .join('submission_images_submission_lnk as l', 'l.submission_image_id', 'i.id')
    .join('submissions as s', 's.id', 'l.submission_id')
    .whereNull('i.removed_at')
    .pluck('s.document_id');
  return rows;
};

export const listSubmissions = async (query: Record<string, any>) => {
  const contract = getContract();
  const filters: Record<string, any> = {};

  for (const name of ['type', 'status', 'priority']) {
    const value = query[name];
    if (value === undefined) continue;
    if (!contract.enums[name]?.includes(value)) invalid(name, value);
    filters[name] = value;
  }

  if (query.category !== undefined) filters.category = { documentId: query.category };

  for (const [field, operator] of [
    ['dateFrom', '$gte'],
    ['dateTo', '$lte'],
  ]) {
    const value = query[field];
    if (value === undefined) continue;
    if (Number.isNaN(Date.parse(String(value)))) invalid(field, value);
    filters.createdAt = { ...filters.createdAt, [operator]: new Date(String(value)).toISOString() };
  }

  if (query.q !== undefined && String(query.q).trim()) {
    const term = String(query.q).trim();
    filters.$or = [
      { productName: { $containsi: term } },
      { comments: { $containsi: term } },
    ];
  }

  if (query.hasImages !== undefined) {
    const withImages = parseBoolean('hasImages', query.hasImages);
    const ids = await imageDocuments();
    filters.documentId = { [withImages ? '$in' : '$notIn']: ids };
  }

  filters.isSpam =
    query.isSpam === undefined ? false : parseBoolean('isSpam', query.isSpam);

  const page = Math.max(1, parseInteger(query.page, 1));
  const defaultLimit = Number(strapi.config.get('api.rest.defaultLimit')) || 25;
  const maxLimit = Number(strapi.config.get('api.rest.maxLimit')) || 100;
  const pageSize = Math.min(maxLimit, Math.max(1, parseInteger(query.pageSize, defaultLimit)));

  const [field, direction = 'desc'] = String(query.sort ?? 'createdAt:desc').split(':');
  if (!SORT_FIELDS.includes(field) || !['asc', 'desc'].includes(direction.toLowerCase())) {
    invalid('sort', query.sort);
  }
  const sort = `${field}:${direction.toLowerCase()}`;

  const [rows, total] = await Promise.all([
    strapi.documents('api::submission.submission').findMany({
      filters,
      fields: [
        'documentId',
        'reference',
        'clientRequestId',
        'type',
        'productName',
        'brand',
        'status',
        'priority',
        'isSpam',
        'alert',
        'source',
        'createdAt',
      ],
      populate: ['category'],
      sort,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    }),
    strapi.documents('api::submission.submission').count({ filters }),
  ]);

  return {
    data: rows.map((row: any) => ({
      documentId: row.documentId,
      reference: row.reference,
      clientRequestId: row.clientRequestId,
      type: row.type,
      productName: row.productName ?? null,
      brand: row.brand ?? null,
      category: row.category?.documentId ?? null,
      status: row.status,
      priority: row.priority,
      isSpam: Boolean(row.isSpam),
      alert: Boolean(row.alert),
      source: row.source,
      createdAt: row.createdAt,
    })),
    meta: { page, pageSize, total },
  };
};

export default { listSubmissions };
