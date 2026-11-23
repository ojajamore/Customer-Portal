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
