export default {
  type: 'content-api',
  routes: [
    {
      method: 'POST',
      path: '/public/submissions',
      handler: 'submission.intake',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/options',
      handler: 'submission.manageOptions',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/reports/export',
      handler: 'submission.exportReport',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/analytics/overview',
      handler: 'submission.analyticsOverview',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/analytics/products',
      handler: 'submission.productsAnalytics',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/analytics/feedback',
      handler: 'submission.feedbackAnalytics',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/submissions',
      handler: 'submission.manageList',
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/manage/submissions/:id',
      handler: 'submission.manageDetail',
      config: { auth: false },
    },
    {
      method: 'PATCH',
      path: '/manage/submissions/:id/status',
      handler: 'submission.manageStatus',
      config: { auth: false },
    },
    {
      method: 'PATCH',
      path: '/manage/submissions/:id/priority',
      handler: 'submission.managePriority',
      config: { auth: false },
    },
    {
      method: 'PATCH',
      path: '/manage/submissions/:id/spam',
      handler: 'submission.manageSpam',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/manage/submissions/:id/notes',
      handler: 'submission.manageNote',
      config: { auth: false },
    },
    {
      method: 'DELETE',
      path: '/manage/submissions/:id',
      handler: 'submission.manageDelete',
      config: { auth: false },
    },
  ],
};
