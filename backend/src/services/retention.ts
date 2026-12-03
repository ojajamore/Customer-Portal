import { deleteStoredImage } from './images';

type ImageRow = { id: number | string; storage_path: string };

export type RetentionCounts = {
  images: number;
  submissions: number;
  spam: number;
  auditLogs: number;
};

const truthy = (value: string | undefined): boolean =>
  ['1', 'true', 'yes', 'on'].includes((value ?? '').toLowerCase());

export const isRetentionCronEnabled = (
  value = process.env.RETENTION_CRON_ENABLED,
): boolean => value === undefined || truthy(value);

export const retentionCronSchedule = (value = process.env.RETENTION_CRON_SCHEDULE): string =>
  value || '0 3 * * *';

export const isRetentionDryRun = (value = process.env.RETENTION_DRY_RUN): boolean =>
  truthy(value);

const retentionNumber = (name: string, fallback: number): number => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const cutoff = (amount: number, unit: 'months' | 'days'): string => {
  const date = new Date();
  if (unit === 'days') {
    date.setUTCDate(date.getUTCDate() - amount);
    return date.toISOString();
  }
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - amount);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString();
};

const deleteIn = async (db: any, table: string, column: string, ids: any[]): Promise<void> => {
  if (ids.length === 0) return;
  await db(table).whereIn(column, ids).del();
};

const removeImages = async (db: any, rows: ImageRow[], dryRun: boolean): Promise<number> => {
  if (rows.length === 0) return 0;
  if (!dryRun) {
    for (const row of rows) await deleteStoredImage(row.storage_path);
    const ids = rows.map((row) => row.id);
    await deleteIn(db, 'submission_images_submission_lnk', 'submission_image_id', ids);
    await deleteIn(db, 'submission_images', 'id', ids);
  }
  return rows.length;
};

export const purgeExpiredImages = async (
  db: any,
  dryRun = isRetentionDryRun(),
): Promise<number> => {
  const rows: ImageRow[] = await db('submission_images')
    .select('id', 'storage_path')
    .where('created_at', '<', cutoff(retentionNumber('RETENTION_IMAGE_MONTHS', 12), 'months'));
  return removeImages(db, rows, dryRun);
};

const SUBMISSION_LINKS = [
  'submissions_category_lnk',
  'submissions_branch_lnk',
  'submissions_demand_group_lnk',
  'status_histories_submission_lnk',
  'management_notes_submission_lnk',
  'match_suggestions_submission_lnk',
];

const SUBMISSION_CHILDREN: [string, string][] = [
  ['status_histories', 'status_history_id'],
  ['management_notes', 'management_note_id'],
  ['match_suggestions', 'match_suggestion_id'],
];

const purgeSubmissions = async (db: any, ids: any[], dryRun: boolean): Promise<number> => {
  if (ids.length === 0) return 0;
  if (!dryRun) {
    const images: ImageRow[] = await db('submission_images as i')
      .join('submission_images_submission_lnk as l', 'l.submission_image_id', 'i.id')
      .select('i.id', 'i.storage_path')
      .whereIn('l.submission_id', ids);
    await removeImages(db, images, false);
    for (const [table, column] of SUBMISSION_CHILDREN) {
      await db(table)
        .whereIn('id', db(`${table}_submission_lnk`).select(column).whereIn('submission_id', ids))
        .del();
    }
    for (const table of SUBMISSION_LINKS) {
      await deleteIn(db, table, 'submission_id', ids);
    }
    await deleteIn(db, 'submissions', 'id', ids);
  }
  return ids.length;
};

export const purgeOldSubmissions = async (
  db: any,
  dryRun = isRetentionDryRun(),
): Promise<number> => {
  const ids: any[] = await db('submissions')
    .pluck('id')
    .where('created_at', '<', cutoff(retentionNumber('RETENTION_SUBMISSION_MONTHS', 24), 'months'));
  return purgeSubmissions(db, ids, dryRun);
};

export const purgeSpamSubmissions = async (
  db: any,
  dryRun = isRetentionDryRun(),
): Promise<number> => {
  const ids: any[] = await db('submissions')
    .pluck('id')
    .where('created_at', '<', cutoff(retentionNumber('RETENTION_SPAM_DAYS', 30), 'days'))
    .where('is_spam', true);
  return purgeSubmissions(db, ids, dryRun);
};

export const deleteSubmissionsByDocumentIds = async (
  db: any,
  documentIds: string[],
): Promise<number> => {
  if (documentIds.length === 0) return 0;
  const ids: any[] = await db('submissions').pluck('id').whereIn('document_id', documentIds);
  return purgeSubmissions(db, ids, false);
};

export const purgeAuditLogs = async (
  db: any,
  dryRun = isRetentionDryRun(),
): Promise<number> => {
  const ids: any[] = await db('audit_logs')
    .pluck('id')
    .where('created_at', '<', cutoff(retentionNumber('RETENTION_AUDIT_MONTHS', 36), 'months'));
  if (!dryRun && ids.length > 0) {
    await deleteIn(db, 'audit_logs_actor_lnk', 'audit_log_id', ids);
    await deleteIn(db, 'audit_logs', 'id', ids);
  }
  return ids.length;
};

export const runRetention = async (db: any = strapi.db.connection): Promise<RetentionCounts> => {
  const dryRun = isRetentionDryRun();
  const counts: RetentionCounts = { images: 0, submissions: 0, spam: 0, auditLogs: 0 };
  const execute = async (knex: any) => {
    counts.images = await purgeExpiredImages(knex, dryRun);
    counts.submissions = await purgeOldSubmissions(knex, dryRun);
    counts.spam = await purgeSpamSubmissions(knex, dryRun);
    counts.auditLogs = await purgeAuditLogs(knex, dryRun);
  };

  if (dryRun) await execute(db);
  else await db.transaction(execute);

  strapi.log.info(
    `retention dryRun=${dryRun} images=${counts.images} submissions=${counts.submissions} spam=${counts.spam} auditLogs=${counts.auditLogs}`,
  );
  return counts;
};

export const registerRetentionCron = (strapi: any): boolean => {
  if (!isRetentionCronEnabled()) return false;

  strapi.cron.add({
    retention: {
      task: async () => {
        await runRetention();
      },
      options: {
        rule: retentionCronSchedule(),
        tz: process.env.TZ || 'Europe/London',
      },
    },
  });
  return true;
};

export default {
  deleteSubmissionsByDocumentIds,
  isRetentionCronEnabled,
  isRetentionDryRun,
  purgeAuditLogs,
  purgeExpiredImages,
  purgeOldSubmissions,
  purgeSpamSubmissions,
  registerRetentionCron,
  retentionCronSchedule,
  runRetention,
};
