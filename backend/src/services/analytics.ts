import { getContract } from './contract';

const DAYS = 30;
const WEEKS = 8;
const RATINGS = [1, 2, 3, 4, 5];

const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

const startOfUtcDay = (value: Date): Date =>
  new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));

const startOfWeekUtc = (value: Date): Date => {
  const date = startOfUtcDay(value);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date;
};

const dayKeys = (from: Date, to: Date): string[] => {
  const dates: string[] = [];
  for (let time = from.getTime(); time <= to.getTime(); time += 86_400_000) {
    dates.push(isoDay(new Date(time)));
  }
  return dates;
};

const weekKeys = (from: Date, to: Date): string[] => {
  const dates: string[] = [];
  for (let time = from.getTime(); time <= to.getTime(); time += 7 * 86_400_000) {
    dates.push(isoDay(new Date(time)));
  }
  return dates;
};

export const getAnalyticsOverview = async (now: Date = new Date()): Promise<Record<string, any>> => {
  const contract = getContract();
  const knex = strapi.db.connection;

  const countBy = async (field: 'type' | 'status' | 'priority'): Promise<Record<string, number>> => {
    const rows: any[] = await knex('submissions')
      .select(field)
      .count('* as count')
      .where('is_spam', false)
      .groupBy(field);

    const counts: Record<string, number> = Object.fromEntries(
      contract.enums[field].map((value: string) => [value, 0]),
    );
    for (const row of rows) {
      if (row[field] in counts) counts[row[field]] = Number(row.count);
    }
    return counts;
  };

  const [type, status, priority] = await Promise.all([
    countBy('type'),
    countBy('status'),
    countBy('priority'),
  ]);

  const to = startOfUtcDay(now);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - (DAYS - 1));

  const trendRows: any[] = await knex('submissions')
    .select(knex.raw("to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as date"))
    .count('* as count')
    .where('is_spam', false)
    .where('created_at', '>=', from.toISOString())
    .groupByRaw("date_trunc('day', created_at)")
    .orderByRaw("date_trunc('day', created_at)");

  const countsByDate = new Map(
    trendRows.map((row) => [String(row.date), Number(row.count)]),
  );
  const trend = dayKeys(from, to).map((date) => ({
    date,
    count: countsByDate.get(date) ?? 0,
  }));
  const total = Object.values(type).reduce((sum, count) => sum + count, 0);

  return {
    counts: { type, status, priority },
    trend,
    meta: { total, days: DAYS, from: isoDay(from), to: isoDay(to) },
  };
};

export const getFeedbackAnalytics = async (): Promise<Record<string, any>> => {
  const contract = getContract();
  const knex = strapi.db.connection;

  const ratingRows: any[] = await knex('submissions')
    .select('rating')
    .count('* as count')
    .where('is_spam', false)
    .whereNotNull('rating')
    .groupBy('rating');

  const categoryRows: any[] = await knex('submissions')
    .select('feedback_category')
    .count('* as count')
    .where('is_spam', false)
    .whereNotNull('feedback_category')
    .groupBy('feedback_category');

  const ratingCounts: Record<number, number> = Object.fromEntries(
    RATINGS.map((rating) => [rating, 0]),
  );
  for (const row of ratingRows) {
    const rating = Number(row.rating);
    if (rating in ratingCounts) ratingCounts[rating] = Number(row.count);
  }

  const categoryCounts: Record<string, number> = Object.fromEntries(
    contract.enums.feedbackCategory.map((category: string) => [category, 0]),
  );
  for (const row of categoryRows) {
    const category = String(row.feedback_category);
    if (category in categoryCounts) categoryCounts[category] = Number(row.count);
  }

  const ratingDistribution = RATINGS.map((rating) => ({
    rating,
    count: ratingCounts[rating],
  }));
  const topCategories = Object.entries(categoryCounts)
    .sort(
      ([categoryA, countA], [categoryB, countB]) =>
        countB - countA || categoryA.localeCompare(categoryB),
    )
    .map(([category, count]) => ({ category, count }));
  const total = ratingDistribution.reduce((sum, item) => sum + item.count, 0);

  return {
    ratingDistribution,
    topCategories,
    meta: { total, categories: contract.enums.feedbackCategory.length },
  };
};

export const getProductsAnalytics = async (
  now: Date = new Date(),
): Promise<Record<string, any>> => {
  const knex = strapi.db.connection;
  const groups: any[] = await knex('product_demand_groups as g')
    .leftJoin('submissions_demand_group_lnk as l', 'l.product_demand_group_id', 'g.id')
    .leftJoin('submissions as s', 's.id', 'l.submission_id')
    .select(
      'g.document_id',
      'g.canonical_name',
      'g.normalized_name',
      'g.brand',
      'g.status',
    )
    .select(
      knex.raw(
        'count(distinct case when s.is_spam = false then s.id end) as submission_count',
      ),
    )
    .where('g.status', 'active')
    .groupBy(
      'g.document_id',
      'g.canonical_name',
      'g.normalized_name',
      'g.brand',
      'g.status',
    )
    // A seeded catalogue has thousands of zero-demand groups. Keep the
    // ranking and its response payload bounded to groups with real demand.
    .havingRaw('count(distinct case when s.is_spam = false then s.id end) > 0')
    .limit(50)
    .orderByRaw('submission_count desc')
    .orderBy('g.canonical_name');

  const to = startOfWeekUtc(now);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - (WEEKS - 1) * 7);

  const weeklyRows: any[] = await knex('submissions_demand_group_lnk as l')
    .join('submissions as s', 's.id', 'l.submission_id')
    .join('product_demand_groups as g', 'g.id', 'l.product_demand_group_id')
    .select('g.document_id as group_id')
    .select(knex.raw("to_char(date_trunc('week', s.created_at), 'YYYY-MM-DD') as week"))
    .countDistinct('s.id as count')
    .where('s.is_spam', false)
    .where('g.status', 'active')
    .where('s.created_at', '>=', from.toISOString())
    .groupBy('g.document_id', knex.raw("date_trunc('week', s.created_at)"));

  const weeks = weekKeys(from, to);
  const weeklyByGroup = new Map(
    groups.map((group) => [
      String(group.document_id),
      Object.fromEntries(weeks.map((week) => [week, 0])),
    ]),
  );
  for (const row of weeklyRows) {
    const counts = weeklyByGroup.get(String(row.group_id));
    if (counts && String(row.week) in counts) counts[String(row.week)] = Number(row.count);
  }

  const data = [...groups]
    .sort(
      (a, b) =>
        Number(b.submission_count) - Number(a.submission_count) ||
        String(a.canonical_name).localeCompare(String(b.canonical_name)),
    )
    .map((group) => ({
      documentId: group.document_id,
      canonicalName: group.canonical_name,
      normalizedName: group.normalized_name,
      brand: group.brand,
      status: group.status,
      submissionCount: Number(group.submission_count),
      weeklyTrend: weeks.map((week) => ({
        week,
        count: weeklyByGroup.get(String(group.document_id))?.[week] ?? 0,
      })),
    }));

  return {
    data,
    meta: { weeks: WEEKS, from: isoDay(from), to: isoDay(to) },
  };
};

export default { getAnalyticsOverview, getFeedbackAnalytics, getProductsAnalytics };
