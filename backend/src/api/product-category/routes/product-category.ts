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
    {
      method: 'GET',
      path: '/manage/category-settings',
      handler: 'product-category.manageCategorySettings',
      config: { auth: false },
    },
    {
      method: 'PATCH',
      path: '/manage/category-settings/:id',
      handler: 'product-category.manageCategoryUpdate',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/manage/categories',
      handler: 'product-category.manageCategoryCreate',
      config: { auth: false },
    },
    {
      method: 'DELETE',
      path: '/manage/category-settings/:id',
      handler: 'product-category.manageCategoryDelete',
      config: { auth: false },
    },
  ],
};
