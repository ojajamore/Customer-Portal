import { ValidationError } from './validation';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_EXPORT_ROW_LIMIT = 10000;
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

const HEADERS = [
  'Reference',
  'Submitted at',
  'Type',
  'Product',
  'Brand',
  'Category',
  'Store',
  'Status',
  'Priority',
  'Rating',
  'Feedback category',
  'Comments',
];

const invalidDate = (field: string, value: unknown): never => {
  throw new ValidationError([
    { field, rule: 'format', message: `Invalid ${field}: ${String(value)}` },
  ]);
};

export const boundary = (field: string, value: unknown, end: boolean): string | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const raw = String(value);
  if (!ISO_DAY.test(raw)) {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) invalidDate(field, value);
    return parsed.toISOString();
  }
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    invalidDate(field, value);
  }
  return `${raw}T${end ? '23:59:59.999' : '00:00:00.000'}Z`;
};

const cell = (value: unknown): string => {
  const raw = value === undefined || value === null ? '' : String(value);
  const text = FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const exportSubmissionsCsv = async (
  query: Record<string, any> = {},
): Promise<{
  csv: string;
  meta: { from?: string; to?: string; count: number; truncated: boolean };
}> => {
  const from = boundary('dateFrom', query.dateFrom, false);
  const to = boundary('dateTo', query.dateTo, true);
  const configured = Number(process.env.REPORT_EXPORT_MAX_ROWS ?? DEFAULT_EXPORT_ROW_LIMIT);
  const limit =
    Number.isFinite(configured) && configured > 0
      ? Math.floor(configured)
      : DEFAULT_EXPORT_ROW_LIMIT;
  if (from && to && Date.parse(from) > Date.parse(to)) {
    throw new ValidationError([
      { field: 'dateTo', rule: 'range', message: 'dateTo must be after dateFrom' },
    ]);
  }

  const knex = strapi.db.connection;
  const rows: any[] = await knex('submissions as s')
    .leftJoin('submissions_category_lnk as sc', 'sc.submission_id', 's.id')
    .leftJoin('product_categories as c', 'c.id', 'sc.product_category_id')
    .select(
      's.reference',
      's.created_at',
      's.type',
      's.product_name',
      's.brand',
      'c.name as category',
      's.store_location',
      's.status',
      's.priority',
      's.rating',
      's.feedback_category',
      's.comments',
    )
    .where('s.is_spam', false)
    .modify((builder: any) => {
      if (from) builder.where('s.created_at', '>=', from);
      if (to) builder.where('s.created_at', '<=', to);
    })
    .orderBy('s.created_at', 'desc')
    .limit(limit + 1);

  const truncated = rows.length > limit;
  const exported = truncated ? rows.slice(0, limit) : rows;
  const lines = [HEADERS.map(cell).join(',')];
  for (const row of exported) {
    lines.push(
      [
        row.reference,
        row.created_at,
        row.type,
        row.product_name,
        row.brand,
        row.category,
        row.store_location,
        row.status,
        row.priority,
        row.rating,
        row.feedback_category,
        row.comments,
      ]
        .map(cell)
        .join(','),
    );
  }

  return {
    csv: `${lines.join('\r\n')}\r\n`,
    meta: { from, to, count: exported.length, truncated },
  };
};

export default { exportSubmissionsCsv };
