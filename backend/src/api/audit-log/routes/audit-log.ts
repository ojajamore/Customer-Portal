export default {
  type: 'content-api',
  routes: [
    {
      method: 'GET',
      path: '/manage/audit-log',
      handler: 'audit-log.manageList',
      config: { auth: false },
    },
  ],
};
