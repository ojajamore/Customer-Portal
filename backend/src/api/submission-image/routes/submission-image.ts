export default {
  type: 'content-api',
  routes: [
    {
      method: 'GET',
      path: '/manage/images/:imageId/file',
      handler: 'submission-image.stream',
      config: { auth: false },
    },
    {
      method: 'DELETE',
      path: '/manage/images/:imageId',
      handler: 'submission-image.remove',
      config: { auth: false },
    },
  ],
};
