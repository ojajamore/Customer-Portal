import { recordAudit } from '../../../services/audit';
import { ApiError, errorBody, toApiError } from '../../../services/errors';
import { ValidationError } from '../../../services/validation';

const UID = 'api::product-category.product-category';
const SUBMISSION_UID = 'api::submission.submission';
const DEMAND_GROUP_UID = 'api::product-demand-group.product-demand-group';

const invalid = (field: string): never => {
  throw new ValidationError([
    { field, rule: 'format', message: `Invalid ${field}` },
  ]);
};

const slugify = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '');

const present = (category: any) => ({
  id: category.documentId,
  name: category.name,
  slug: category.slug,
  active: Boolean(category.active),
  sortOrder: Number(category.sortOrder ?? 0),
});

export default {
  async manageCategories(ctx: any) {
    const categories = await strapi
      .documents('api::product-category.product-category')
      .findMany({ filters: { active: true }, sort: 'sortOrder:asc' });

    ctx.body = categories.map(({ documentId, name, slug }) => ({
      id: documentId,
      name,
      slug,
    }));
  },

  async manageCategorySettings(ctx: any) {
    try {
      const categories = await strapi.documents(UID).findMany({ sort: 'sortOrder:asc' });
      const data = categories.map(present);
      ctx.body = { data, meta: { total: data.length } };
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageCategoryUpdate(ctx: any) {
    try {
      const body = ctx.request?.body ?? {};
      const data: Record<string, any> = {};
      if (body.active !== undefined) {
        if (typeof body.active !== 'boolean') invalid('active');
        data.active = body.active;
      }
      if (body.sortOrder !== undefined) {
        const sortOrder = Number(body.sortOrder);
        if (!Number.isInteger(sortOrder) || sortOrder < 0) invalid('sortOrder');
        data.sortOrder = sortOrder;
      }
      if (Object.keys(data).length === 0) invalid('active');

      const category: any = await strapi.documents(UID).findOne({
        documentId: ctx.params.id,
        fields: ['documentId', 'name', 'slug', 'active', 'sortOrder'],
      });
      if (!category) throw new ApiError(404, 'NOT_FOUND', 'Category not found');
      if (data.active === false && category.active) {
        const active: any[] = await strapi.documents(UID).findMany({
          filters: { active: true },
          fields: ['documentId'],
          limit: 2,
        });
        if (active.length <= 1) {
          throw new ApiError(409, 'CATEGORY_LAST_ACTIVE', 'At least one active category is required.');
        }
      }

      const updated: any = await strapi.documents(UID).update({
        documentId: category.documentId,
        data,
      });
      const changes = Object.entries(data)
        .map(([field, value]) => `${field}=${value}`)
        .join(', ');
      await recordAudit(
        'category.update',
        UID,
        category.documentId,
        `Category ${category.name}: ${changes}`,
        ctx.state?.user,
      );
      ctx.body = present({ ...category, ...updated });
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageCategoryCreate(ctx: any) {
    try {
      const body = ctx.request?.body ?? {};
      if (typeof body.name !== 'string') invalid('name');
      const name = body.name.trim().replace(/\s+/g, ' ');
      const slug = slugify(name);
      if (!name || name.length > 100 || !slug) invalid('name');

      if (body.active !== undefined && typeof body.active !== 'boolean') invalid('active');
      const active = body.active ?? true;
      let sortOrder: number;
      if (body.sortOrder === undefined) {
        sortOrder = 0;
      } else {
        sortOrder = Number(body.sortOrder);
        if (!Number.isInteger(sortOrder) || sortOrder < 0) invalid('sortOrder');
      }

      const existing: any[] = await strapi.documents(UID).findMany({
        fields: ['documentId', 'slug', 'sortOrder'],
        limit: 1000,
      });
      if (existing.some((category) => category.slug === slug)) {
        throw new ValidationError([
          { field: 'slug', rule: 'format', message: `Category slug ${slug} already exists` },
        ]);
      }
      if (body.sortOrder === undefined) {
        sortOrder = existing.reduce(
          (max, category) => Math.max(max, Number(category.sortOrder ?? 0)),
          0,
        ) + 1;
      }

      const created: any = await strapi.documents(UID).create({
        data: { name, slug, active, sortOrder },
      });
      await recordAudit(
        'category.create',
        UID,
        created.documentId,
        `Category ${name}: slug=${slug}, active=${active}, sortOrder=${sortOrder}`,
        ctx.state?.user,
      );
      ctx.status = 201;
      ctx.body = present(created);
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageCategoryDelete(ctx: any) {
    try {
      const category: any = await strapi.documents(UID).findOne({
        documentId: ctx.params.id,
        fields: ['documentId', 'name', 'slug', 'active', 'sortOrder'],
      });
      if (!category) throw new ApiError(404, 'NOT_FOUND', 'Category not found');

      const [submissions, groups] = await Promise.all([
        strapi.documents(SUBMISSION_UID).findMany({
          filters: { category: { documentId: category.documentId } },
          fields: ['documentId'],
          limit: 1,
        }),
        strapi.documents(DEMAND_GROUP_UID).findMany({
          filters: { category: { documentId: category.documentId } },
          fields: ['documentId'],
          limit: 1,
        }),
      ]);
      if (submissions.length > 0 || groups.length > 0) {
        throw new ApiError(
          409,
          'CATEGORY_IN_USE',
          'Category is used by submissions or demand groups. Disable it instead.',
        );
      }

      if (category.active) {
        const active: any[] = await strapi.documents(UID).findMany({
          filters: { active: true },
          fields: ['documentId'],
          limit: 2,
        });
        if (active.length <= 1) {
          throw new ApiError(409, 'CATEGORY_LAST_ACTIVE', 'At least one active category is required.');
        }
      }

      await strapi.documents(UID).delete({ documentId: category.documentId });
      await recordAudit(
        'category.delete',
        UID,
        category.documentId,
        `Category ${category.name}: deleted`,
        ctx.state?.user,
      );
      ctx.body = { id: category.documentId, deleted: true };
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async list(ctx: any) {
    const categories = await strapi
      .documents('api::product-category.product-category')
      .findMany({ filters: { active: true }, sort: 'sortOrder:asc' });

    ctx.set('Cache-Control', 'no-store');
    ctx.status = 200;
    ctx.body = categories.map(({ documentId, name, slug }) => ({
      id: documentId,
      name,
      slug,
    }));
  },
};
