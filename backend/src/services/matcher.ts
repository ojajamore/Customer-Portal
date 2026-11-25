import { getContract } from './contract';
import { normalizeBrand } from './normalization';

export type MatchCandidate = {
  submissionId: string;
  groupId: string;
  textScore: number | string;
  submissionBrand?: string | null;
  groupBrand?: string | null;
  submissionCategoryId?: number | null;
  groupCategoryId?: number | null;
};

export type ScoredCandidate = MatchCandidate & { score: number };

const BRAND_BOOST = 0.08;
const CATEGORY_BOOST = 0.07;

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

const matchingTypes = (): string[] =>
  getContract().enums.type.filter((type: string) =>
    ['missing_product', 'product_suggestion'].includes(type),
  );

export const isMatchCronEnabled = (value = process.env.MATCH_CRON_ENABLED): boolean =>
  value === undefined || ['1', 'true', 'yes', 'on'].includes((value ?? '').toLowerCase());

export const matchCronSchedule = (value = process.env.MATCH_CRON_SCHEDULE): string =>
  value || '*/5 * * * *';

export const matchThreshold = (): number => {
  const configured = Number(process.env.MATCH_THRESHOLD);
  return Number.isFinite(configured) && configured >= 0 && configured <= 1 ? configured : 0.5;
};

export const scoreMatch = (candidate: MatchCandidate): ScoredCandidate => {
  const base = Number(candidate.textScore);
  const submissionBrand = normalizeBrand(candidate.submissionBrand);
  const groupBrand = normalizeBrand(candidate.groupBrand);
  const sameBrand = Boolean(submissionBrand && submissionBrand === groupBrand);
  const sameCategory =
    candidate.submissionCategoryId != null &&
    candidate.submissionCategoryId === candidate.groupCategoryId;

  return {
    ...candidate,
    score: clamp(base + (sameBrand ? BRAND_BOOST : 0) + (sameCategory ? CATEGORY_BOOST : 0)),
  };
};

export const selectSuggestions = (
  candidates: MatchCandidate[],
  limit = 3,
): ScoredCandidate[] => {
  const bestBySubmission = new Map<string, ScoredCandidate>();

  for (const candidate of candidates.map(scoreMatch)) {
    const current = bestBySubmission.get(candidate.submissionId);
    if (!current || candidate.score > current.score) {
      bestBySubmission.set(candidate.submissionId, candidate);
    }
  }

  return [...bestBySubmission.values()]
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.textScore) - Number(a.textScore) ||
        a.groupId.localeCompare(b.groupId),
    )
    .slice(0, limit);
};

export const fetchCandidates = async (): Promise<MatchCandidate[]> => {
  const knex = strapi.db.connection;

  const rows = await knex('submissions as s')
    .joinRaw(
      'join product_demand_groups as g on g.status = ? and g.normalized_name % s.normalized_name',
      ['active'],
    )
    .leftJoin('submissions_category_lnk as sc', 'sc.submission_id', 's.id')
    .leftJoin('product_demand_groups_category_lnk as gc', 'gc.product_demand_group_id', 'g.id')
    .select(
      's.document_id as submissionId',
      'g.document_id as groupId',
      's.brand as submissionBrand',
      'g.brand as groupBrand',
      'sc.product_category_id as submissionCategoryId',
      'gc.product_category_id as groupCategoryId',
    )
    .select(knex.raw('similarity(g.normalized_name, s.normalized_name) as textScore'))
    .whereIn('s.type', matchingTypes())
    .whereNull('s.match_processed_at')
    .whereNotNull('s.normalized_name')
    .whereRaw('similarity(g.normalized_name, s.normalized_name) >= ?', [matchThreshold()]);

  return rows.map((row: any) => ({
    submissionId: String(row.submissionId),
    groupId: String(row.groupId),
    textScore: Number(row.textScore),
    submissionBrand: row.submissionBrand ?? null,
    groupBrand: row.groupBrand ?? null,
    submissionCategoryId: row.submissionCategoryId ? Number(row.submissionCategoryId) : null,
    groupCategoryId: row.groupCategoryId ? Number(row.groupCategoryId) : null,
  }));
};

export const fetchPendingSubmissionIds = async (): Promise<string[]> => {
  const knex = strapi.db.connection;
  const rows: any[] = await knex('submissions as s')
    .select('s.document_id as submissionId')
    .whereIn('s.type', matchingTypes())
    .whereNull('s.match_processed_at')
    .whereNotNull('s.normalized_name');

  return rows.map((row) => String(row.submissionId));
};

export const markSubmissionsProcessed = async (
  submissionIds: string[],
): Promise<number> => {
  if (submissionIds.length === 0) return 0;

  return strapi.db.connection('submissions')
    .whereIn('document_id', submissionIds)
    .whereNull('match_processed_at')
    .update({ match_processed_at: new Date().toISOString() });
};

const hasExistingSuggestion = async (
  submissionId: string,
  groupId: string,
): Promise<boolean> => {
  const existing: any[] = await strapi.documents('api::match-suggestion.match-suggestion').findMany({
    filters: {
      submission: { documentId: submissionId },
      demandGroup: { documentId: groupId },
    },
    fields: ['documentId'],
    limit: 1,
  });
  return existing.length > 0;
};

export const createSuggestions = async (
  candidates: MatchCandidate[],
): Promise<ScoredCandidate[]> => {
  const created: ScoredCandidate[] = [];

  for (const candidate of selectSuggestions(candidates)) {
    if (await hasExistingSuggestion(candidate.submissionId, candidate.groupId)) continue;

    await strapi.documents('api::match-suggestion.match-suggestion').create({
      data: {
        submission: candidate.submissionId,
        demandGroup: candidate.groupId,
        score: candidate.score,
        status: 'suggested',
      },
    });
    created.push(candidate);
  }

  return created;
};

let matcherRunning = false;

export const runMatcher = async (): Promise<ScoredCandidate[]> => {
  if (matcherRunning) {
    strapi.log.info('match-suggestions skipped: already running');
    return [];
  }

  matcherRunning = true;
  try {
    const pendingIds = await fetchPendingSubmissionIds();
    const candidates = await fetchCandidates();
    const created = await createSuggestions(candidates);
    const processedIds = [
      ...new Set([...pendingIds, ...candidates.map((candidate) => candidate.submissionId)]),
    ];
    const processed = await markSubmissionsProcessed(processedIds);
    strapi.log.info(`match-suggestions processed ${processed} created ${created.length}`);
    return created;
  } finally {
    matcherRunning = false;
  }
};

export const enqueueMatch = async (payload: {
  documentId: string;
  type: string;
  [key: string]: unknown;
}): Promise<void> => {
  strapi.log.info(`match-enqueue ${payload.documentId} ${payload.type}`);
  try {
    await runMatcher();
  } catch (error) {
    strapi.log.error(`match-suggestions failed ${String(error)}`);
  }
};

export const registerMatchCron = (strapi: any): boolean => {
  if (!isMatchCronEnabled()) return false;

  strapi.cron.add({
    'match-suggestions': {
      task: async () => {
        await runMatcher();
      },
      options: {
        rule: matchCronSchedule(),
        tz: process.env.TZ || 'Europe/London',
      },
    },
  });
  return true;
};

export default {
  createSuggestions,
  enqueueMatch,
  fetchCandidates,
  fetchPendingSubmissionIds,
  isMatchCronEnabled,
  markSubmissionsProcessed,
  matchCronSchedule,
  matchThreshold,
  registerMatchCron,
  runMatcher,
  scoreMatch,
  selectSuggestions,
};
