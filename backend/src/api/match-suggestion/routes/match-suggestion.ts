export default {
  type: 'content-api',
  routes: [
    {
      method: 'GET',
      path: '/manage/match-suggestions',
      handler: 'match-suggestion.manageList',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/manage/match-suggestions/:id/confirm',
      handler: 'match-suggestion.manageConfirm',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/manage/match-suggestions/:id/reject',
      handler: 'match-suggestion.manageReject',
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/manage/match-suggestions/:id/create-group',
      handler: 'match-suggestion.manageCreateGroup',
      config: { auth: false },
    },
  ],
};
