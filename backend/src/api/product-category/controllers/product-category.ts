import { recordAudit } from '../../../services/audit';
import { ApiError, errorBody, toApiError } from '../../../services/errors';
import { ValidationError } from '../../../services/validation';

const UID = 'api::product-category.product-category';

const invalid = (field: string): never => {
  throw new ValidationError([
    { field, rule: 'format', message: `Invalid ${field}` },
  ]);
};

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

  async list(ctx: any) {
    const categories = await strapi
      .documents('api::product-category.product-category')
      .findMany({ filters: { active: true }, sort: 'sortOrder:asc' });

    ctx.set('Cache-Control', 'public, max-age=300');
    ctx.status = 200;
    ctx.body = categories.map(({ documentId, name, slug }) => ({
      id: documentId,
      name,
      slug,
    }));
  },
};
