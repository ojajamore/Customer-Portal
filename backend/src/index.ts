import { statusHistoryMiddleware } from './middlewares/status-history';
import { getContract } from './services/contract';
import { applyPermissions } from './services/permissions';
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
  },
};
