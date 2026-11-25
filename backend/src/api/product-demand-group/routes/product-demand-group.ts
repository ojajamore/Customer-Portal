export default {
  type: 'content-api',
  routes: [
    {
      method: 'GET',
      path: '/manage/demand-groups',
      handler: 'product-demand-group.manageList',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/manage/demand-groups',
      handler: 'product-demand-group.manageCreate',
      config: { auth: false },
    },
    {
      method: 'PATCH',
      path: '/manage/demand-groups/:id',
      handler: 'product-demand-group.manageUpdate',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/manage/demand-groups/:id/merge',
      handler: 'product-demand-group.manageMerge',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/demand-groups/:id/submissions',
      handler: 'product-demand-group.manageSubmissions',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/manage/demand-groups/:id/split',
      handler: 'product-demand-group.manageSplit',
      config: { auth: false },
    },
  ],
};
