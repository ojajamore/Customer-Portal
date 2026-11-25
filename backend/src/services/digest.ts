import { sendAlertMail, type AlertMail, type MailSender } from './alerts';

export type DailyDigestEntry = {
  reference: string;
  type: string;
  priority: string;
};

const truthy = (value: string | undefined): boolean =>
  ['1', 'true', 'yes', 'on'].includes((value ?? '').trim().toLowerCase());

export const isDailyDigestEnabled = (
  value = process.env.DAILY_DIGEST_ENABLED,
): boolean => truthy(value);

export const dailyDigestSchedule = (value = process.env.DAILY_DIGEST_SCHEDULE): string =>
  value || '0 7 * * *';

export const dailyDigestLookbackHours = (
  value = process.env.DAILY_DIGEST_LOOKBACK_HOURS,
): number => {
  const configured = Number(value);
  return Number.isFinite(configured) && configured > 0 ? configured : 24;
};

const countBy = (
  entries: DailyDigestEntry[],
  field: 'type' | 'priority',
): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const entry of entries) {
    const key = entry[field] || 'unknown';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
};

const formatCounts = (counts: Record<string, number>): string => {
  const keys = Object.keys(counts).sort();
  return keys.length > 0 ? keys.map((key) => `${key}=${counts[key]}`).join(', ') : '-';
};

export const dailyDigestMail = (
  entries: DailyDigestEntry[],
  from: string,
  to: string,
  now: Date = new Date(),
): AlertMail => {
  const references = entries.map((entry) => entry.reference).sort().join(', ') || '-';
  const types = formatCounts(countBy(entries, 'type'));
  const priorities = formatCounts(countBy(entries, 'priority'));

  return {
    from,
    to,
    subject: `Daily digest ${now.toISOString().slice(0, 10)}`,
    text: `Count: ${entries.length}\nReferences: ${references}\nType: ${types}\nPriority: ${priorities}\n`,
  };
};

const fetchDigestEntries = async (
  now: Date,
  db: any = strapi.db.connection,
): Promise<DailyDigestEntry[]> => {
  const from = new Date(now.getTime() - dailyDigestLookbackHours() * 3_600_000).toISOString();
  const rows: any[] = await db('submissions as s')
    .select('s.reference', 's.type', 's.priority')
    .where('s.is_spam', false)
    .where('s.created_at', '>=', from);

  return rows.map((row) => ({
    reference: String(row.reference ?? ''),
    type: String(row.type ?? ''),
    priority: String(row.priority ?? ''),
  }));
};

export const sendDailyDigest = async (
  sendMail: MailSender = sendAlertMail,
  now: Date = new Date(),
): Promise<void> => {
  const host = process.env.SMTP_HOST;
  const to = process.env.ALERT_EMAIL_TO;
  const from = process.env.ALERT_EMAIL_FROM || process.env.SMTP_USER;

  if (!host || !to || !from) {
    strapi.log.warn('daily-digest skipped: SMTP destination not configured');
    return;
  }

  try {
    const entries = await fetchDigestEntries(now);
    await sendMail(dailyDigestMail(entries, from, to, now));
    strapi.log.info(`daily-digest sent count=${entries.length}`);
  } catch (error) {
    strapi.log.error(`daily-digest failed: ${String(error)}`);
  }
};

export const registerDigestCron = (strapi: any): boolean => {
  if (!isDailyDigestEnabled()) return false;

  strapi.cron.add({
    'daily-digest': {
      task: async () => {
        await sendDailyDigest();
      },
      options: {
        rule: dailyDigestSchedule(),
        tz: process.env.TZ || 'Europe/London',
      },
    },
  });
  return true;
};

export default {
  dailyDigestLookbackHours,
  dailyDigestMail,
  dailyDigestSchedule,
  isDailyDigestEnabled,
  registerDigestCron,
  sendDailyDigest,
};
