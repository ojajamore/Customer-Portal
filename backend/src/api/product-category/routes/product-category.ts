export default {
  type: 'content-api',
  routes: [
    {
      method: 'GET',
      path: '/public/categories',
      handler: 'product-category.list',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/categories',
      handler: 'product-category.manageCategories',
      config: { auth: false },
    },
  ],
};
