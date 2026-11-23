import { ApiError } from './errors';

export type QuotaDecision = {
  total: number;
  cap: number;
  threshold: number;
  exceeded: boolean;
  shouldAlert: boolean;
};

const envBytes = (value: string | undefined, fallbackMb: number): number => {
  const mb = Number(value ?? fallbackMb);
  return (Number.isFinite(mb) && mb > 0 ? mb : fallbackMb) * 1024 * 1024;
};

export const quotaDecision = (
  before: number,
  bytes: number,
  alerted: boolean,
): QuotaDecision => {
  const cap = envBytes(process.env.UPLOAD_DAILY_CAP_MB, 200);
  const budget = envBytes(process.env.DISK_BUDGET_MB, 5120);
  const threshold = Math.floor(budget * 0.7);
  const total = before + bytes;
  return {
    total,
    cap,
    threshold,
    exceeded: total > cap,
    shouldAlert: !alerted && total >= threshold,
  };
};

export const ensureUploadQuotaTable = async (strapi: any): Promise<void> => {
  await strapi.db.connection.raw(`CREATE TABLE IF NOT EXISTS upload_quotas (
    day date PRIMARY KEY,
    bytes bigint NOT NULL DEFAULT 0,
    alerted boolean NOT NULL DEFAULT false
  )`);
};

export const recordUploadBytes = async (trx: any, bytes: number): Promise<QuotaDecision> => {
  const day = new Date().toISOString().slice(0, 10);
  const existing = await trx('upload_quotas').where({ day }).forUpdate().first();
  const decision = quotaDecision(Number(existing?.bytes ?? 0), bytes, Boolean(existing?.alerted));
  if (decision.exceeded) {
    throw new ApiError(413, 'UPLOAD_QUOTA_EXCEEDED', 'Daily upload quota exceeded');
  }

  await trx('upload_quotas')
    .insert({
      day,
      bytes: decision.total,
      alerted: decision.shouldAlert,
    })
    .onConflict('day')
    .merge({
      bytes: decision.total,
      alerted: decision.shouldAlert || Boolean(existing?.alerted),
    });

  return decision;
};

export default {
  ensureUploadQuotaTable,
  quotaDecision,
  recordUploadBytes,
};
