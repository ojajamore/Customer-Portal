import { getContract } from './contract';
import { ApiError } from './errors';
import { normalizeProductName } from './normalization';
import { ValidationError } from './validation';

const UID = 'api::product-demand-group.product-demand-group';

type DemandGroupInput = {
  canonicalName?: unknown;
  brand?: unknown;
  category?: unknown;
  notes?: unknown;
};

type SplitGroupInput = DemandGroupInput & { submissionIds?: unknown };

const text = (field: string, value: unknown, max: number, required = false): string | undefined => {
  if (value === undefined || value === null || value === '') {
    if (required) {
      throw new ValidationError([
        { field, rule: 'required', message: `${field} is required` },
      ]);
    }
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new ValidationError([{ field, rule: 'unknown', message: `${field} must be text` }]);
  }
  if (value.length > max) {
    throw new ValidationError([{ field, rule: 'maxLength', message: `${field} is too long` }]);
  }
  return value;
};

export const buildDemandGroupData = (input: DemandGroupInput): Record<string, any> => {
  const contract = getContract();
  const data: Record<string, any> = {};
  const canonicalName = text('canonicalName', input.canonicalName, contract.limits.productName, true);
  if (canonicalName !== undefined) {
    data.canonicalName = canonicalName;
    data.normalizedName = normalizeProductName(canonicalName);
  }
  const brand = text('brand', input.brand, contract.limits.brand);
  if (brand !== undefined) data.brand = brand;
  const notes = text('notes', input.notes, contract.limits.comments);
  if (notes !== undefined) data.notes = notes;
  if (input.category !== undefined) data.category = input.category;
  return data;
};

const fromRow = (row: any): Record<string, any> => ({
  id: row.document_id ?? row.documentId,
  canonicalName: row.canonical_name ?? row.canonicalName,
  normalizedName: row.normalized_name ?? row.normalizedName,
  brand: row.brand ?? null,
  category: row.category ?? null,
  status: row.status ?? 'active',
  notes: row.notes ?? null,
  submissionCount: Number(row.submission_count ?? row.submissionCount ?? 0),
});

const groupRow = async (documentId: string): Promise<any> => {
  const row = await strapi.db
    .connection('product_demand_groups')
    .where({ document_id: documentId })
    .first();
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Demand group not found');
  return row;
};

const resolveCategory = async (category: unknown): Promise<unknown> => {
  if (category === undefined || category === null || category === '') return undefined;
  const found: any = await strapi
    .documents('api::product-category.product-category')
    .findOne({ documentId: String(category) });
  if (!found) {
    throw new ValidationError([
      { field: 'category', rule: 'unknown', message: 'Unknown category' },
    ]);
  }
  return found.documentId;
};

export const listDemandGroups = async (): Promise<{
  data: Record<string, any>[];
  meta: { total: number };
}> => {
  const knex = strapi.db.connection;
  const rows = await knex('product_demand_groups as g')
    .leftJoin('submissions_demand_group_lnk as l', 'l.product_demand_group_id', 'g.id')
    .leftJoin('submissions as s', function joinSubmissions() {
      this.on('s.id', '=', 'l.submission_id').andOn('s.is_spam', '=', knex.raw('?', [false]));
    })
    .select(
      'g.document_id',
      'g.canonical_name',
      'g.normalized_name',
      'g.brand',
      'g.status',
      'g.notes',
    )
    .countDistinct('s.id as submission_count')
    .where('g.status', 'active')
    .groupBy('g.document_id', 'g.canonical_name', 'g.normalized_name', 'g.brand', 'g.status', 'g.notes')
    .orderBy('g.canonical_name');

  return { data: rows.map(fromRow), meta: { total: rows.length } };
};

export const createDemandGroup = async (input: DemandGroupInput): Promise<Record<string, any>> => {
  const data = buildDemandGroupData(input);
  if (data.category !== undefined) data.category = await resolveCategory(data.category);
  const group: any = await strapi.documents(UID).create({ data });
  return fromRow(group);
};

export const updateDemandGroup = async (
  documentId: string,
  input: DemandGroupInput,
): Promise<Record<string, any>> => {
  await groupRow(documentId);
  const data = buildDemandGroupData(input);
  if (data.category !== undefined) data.category = await resolveCategory(data.category);
  const group: any = await strapi.documents(UID).update({ documentId, data });
  return fromRow(group);
};

export const mergeDemandGroups = async (
  targetId: string,
  sourceIds: string[],
  actor?: string,
): Promise<Record<string, any>> => {
  if (!Array.isArray(sourceIds) || sourceIds.length === 0) {
    throw new ValidationError([
      { field: 'sourceIds', rule: 'required', message: 'Select at least one source group' },
    ]);
  }
  const sources = [...new Set(sourceIds)].filter((id) => id !== targetId);
  if (sources.length === 0) {
    throw new ValidationError([
      { field: 'sourceIds', rule: 'unknown', message: 'Choose different source groups' },
    ]);
  }

  const target = await groupRow(targetId);
  const sourceRows = await Promise.all(sources.map(groupRow));
  const sourceDatabaseIds = sourceRows.map((row) => row.id);
  const knex = strapi.db.connection;

  await strapi.db.transaction(async () => {
    const duplicates = await knex('submissions_demand_group_lnk')
      .whereIn('submission_id', (builder) =>
        builder
          .select('submission_id')
          .from('submissions_demand_group_lnk')
          .where('product_demand_group_id', target.id),
      )
      .whereIn('product_demand_group_id', sourceDatabaseIds);
    if (duplicates.length) {
      await knex('submissions_demand_group_lnk')
        .whereIn('id', duplicates.map((row: any) => row.id))
        .del();
    }

    await knex('submissions_demand_group_lnk')
      .whereIn('product_demand_group_id', sourceDatabaseIds)
      .update({ product_demand_group_id: target.id });

    for (const source of sourceRows) {
      const note = `${source.notes ? `${source.notes}\n` : ''}Merged into ${target.canonical_name}.`;
      await strapi.documents(UID).update({
        documentId: source.document_id,
        data: { status: 'merged', notes: note.slice(0, 2000) } as any,
      });
      await strapi.documents('api::audit-log.audit-log').create({
        data: {
          action: 'demandGroup.merge',
          entityType: UID,
          entityId: source.document_id,
          summary: `Merged ${source.canonical_name} into ${target.canonical_name} (${actor ?? 'manager'})`,
        },
      });
    }
  });

  return listDemandGroups().then((result) =>
    result.data.find((group) => group.id === targetId) ?? fromRow(target),
  );
};

export const listDemandGroupSubmissions = async (
  documentId: string,
): Promise<{ data: Record<string, any>[]; meta: { total: number } }> => {
  const group = await groupRow(documentId);
  const rows: any[] = await strapi.db
    .connection('submissions_demand_group_lnk as l')
    .join('submissions as s', 's.id', '=', 'l.submission_id')
    .select(
      's.document_id as documentId',
      's.reference as reference',
      's.product_name as productName',
      's.brand as brand',
    )
    .where('l.product_demand_group_id', group.id)
    .where('s.is_spam', false)
    .orderBy('s.created_at', 'desc');

  return {
    data: rows.map((row) => ({
      documentId: row.documentId ?? row.document_id,
      reference: row.reference ?? null,
      productName: row.productName ?? row.product_name ?? null,
      brand: row.brand ?? null,
    })),
    meta: { total: rows.length },
  };
};

export const splitDemandGroup = async (
  sourceId: string,
  input: SplitGroupInput,
  actor?: string,
): Promise<Record<string, any>> => {
  if (!Array.isArray(input.submissionIds) || input.submissionIds.length === 0) {
    throw new ValidationError([
      { field: 'submissionIds', rule: 'required', message: 'Select at least one submission' },
    ]);
  }
  const submissionIds = [...new Set(input.submissionIds.map(String))];
  const source = await groupRow(sourceId);
  const data = buildDemandGroupData(input);
  if (data.category !== undefined) data.category = await resolveCategory(data.category);

  const knex = strapi.db.connection;
  const links: any[] = await knex('submissions_demand_group_lnk as l')
    .join('submissions as s', 's.id', '=', 'l.submission_id')
    .where('l.product_demand_group_id', source.id)
    .whereIn('s.document_id', submissionIds)
    .select('l.id as id', 's.document_id as documentId');
  if (links.length !== submissionIds.length) {
    throw new ValidationError([
      { field: 'submissionIds', rule: 'unknown', message: 'Some submissions are not in this group' },
    ]);
  }

  let newDocumentId = '';
  await strapi.db.transaction(async () => {
    const created: any = await strapi.documents(UID).create({ data });
    newDocumentId = created.documentId ?? created.document_id;
    const createdRow = await groupRow(newDocumentId);
    await knex('submissions_demand_group_lnk')
      .whereIn('id', links.map((link) => link.id))
      .update({ product_demand_group_id: createdRow.id });
    await strapi.documents('api::audit-log.audit-log').create({
      data: {
        action: 'demandGroup.split',
        entityType: UID,
        entityId: newDocumentId,
        summary: `Split ${links.length} submissions from ${source.canonical_name} into ${data.canonicalName} (${actor ?? 'manager'})`,
      },
    });
  });

  return listDemandGroups().then((result) =>
    result.data.find((group) => group.id === newDocumentId) ?? fromRow({ documentId: newDocumentId, ...data }),
  );
};

export default {
  buildDemandGroupData,
  createDemandGroup,
  listDemandGroups,
  listDemandGroupSubmissions,
  mergeDemandGroups,
  splitDemandGroup,
  updateDemandGroup,
};
