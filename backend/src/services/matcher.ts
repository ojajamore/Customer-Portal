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
  const contract = getContract();
  const types = contract.enums.type.filter((type: string) =>
    ['missing_product', 'product_suggestion'].includes(type),
  );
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
    .whereIn('s.type', types)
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

const hasExistingSuggestion = async (
  submissionId: string,
  groupId: string,
): Promise<boolean> => {
  const existing: any[] = await strapi.documents('api::match-suggestion.match-suggestion').findMany({
    filters: {
      submission: { documentId: submissionId },
      demandGroup: { documentId: groupId },
      status: { $in: ['suggested', 'confirmed'] },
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

export const runMatcher = async (): Promise<ScoredCandidate[]> => {
  const candidates = await fetchCandidates();
  const created = await createSuggestions(candidates);
  strapi.log.info(`match-suggestions created ${created.length}`);
  return created;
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

export default {
  createSuggestions,
  enqueueMatch,
  fetchCandidates,
  matchThreshold,
  runMatcher,
  scoreMatch,
  selectSuggestions,
};
