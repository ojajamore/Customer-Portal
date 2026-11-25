import { statusHistoryMiddleware } from './middlewares/status-history';
import { getContract } from './services/contract';
import { registerDigestCron } from './services/digest';
import { registerMatchCron } from './services/matcher';
import { applyPermissions } from './services/permissions';
import { registerRetentionCron } from './services/retention';
import { ensureUploadQuotaTable } from './services/upload-quota';

const disableUsersPermissionsRegistration = async (strapi: any) => {
  const store = strapi.store({
    type: 'plugin',
    name: 'users-permissions',
    key: 'advanced',
  });
  const advanced = (await store.get()) ?? {};
  await store.set({
    value: {
      ...advanced,
      allow_register: false,
      email_confirmation: false,
    },
  });
};

export default {
  register({ strapi }: any) {
    strapi.documents.use(statusHistoryMiddleware);
    strapi.log.info('registered status history middleware');
  },

  async bootstrap({ strapi }: any) {
    getContract();
    await ensureUploadQuotaTable(strapi);
    await applyPermissions(strapi);
    await disableUsersPermissionsRegistration(strapi);
    if (registerDigestCron(strapi)) {
      strapi.log.info('registered daily-digest cron');
    }
    if (registerMatchCron(strapi)) {
      strapi.log.info('registered match-suggestions cron');
    }
    if (registerRetentionCron(strapi)) {
      strapi.log.info('registered retention cron');
    }
  },
};
