import { statusHistoryMiddleware } from './middlewares/status-history';
import { getContract } from './services/contract';
import { registerMatchCron } from './services/matcher';
import { applyPermissions } from './services/permissions';
import { registerRetentionCron } from './services/retention';
import { ensureUploadQuotaTable } from './services/upload-quota';

export default {
  register({ strapi }: any) {
    strapi.documents.use(statusHistoryMiddleware);
    strapi.log.info('registered status history middleware');
  },

  async bootstrap({ strapi }: any) {
    getContract();
    await ensureUploadQuotaTable(strapi);
    await applyPermissions(strapi);
    if (registerMatchCron(strapi)) {
      strapi.log.info('registered match-suggestions cron');
    }
    if (registerRetentionCron(strapi)) {
      strapi.log.info('registered retention cron');
    }
  },
};
