import {
  createDemandGroup,
  listDemandGroupSubmissions,
  listDemandGroups,
  mergeDemandGroups,
  splitDemandGroup,
  updateDemandGroup,
} from '../../../services/demand-groups';
import { errorBody, toApiError } from '../../../services/errors';

export default {
  async manageList(ctx: any) {
    try {
      ctx.body = await listDemandGroups();
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageCreate(ctx: any) {
    try {
      ctx.status = 201;
      ctx.body = await createDemandGroup(ctx.request?.body ?? {});
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageUpdate(ctx: any) {
    try {
      ctx.body = await updateDemandGroup(ctx.params.id, ctx.request?.body ?? {});
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageMerge(ctx: any) {
    try {
      const body = ctx.request?.body ?? {};
      ctx.body = await mergeDemandGroups(
        body.targetId,
        body.sourceIds,
        ctx.state.user?.email ?? ctx.state.user?.username,
      );
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageSubmissions(ctx: any) {
    try {
      ctx.body = await listDemandGroupSubmissions(ctx.params.id);
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageSplit(ctx: any) {
    try {
      ctx.status = 201;
      ctx.body = await splitDemandGroup(
        ctx.params.id,
        ctx.request?.body ?? {},
        ctx.state.user?.email ?? ctx.state.user?.username,
      );
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },
};
