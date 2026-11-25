import {
  confirmMatchSuggestion,
  createGroupFromSuggestion,
  listMatchSuggestions,
  rejectMatchSuggestion,
} from '../../../services/match-suggestions';
import { errorBody, toApiError } from '../../../services/errors';

export default {
  async manageList(ctx: any) {
    try {
      ctx.body = await listMatchSuggestions(ctx.query ?? {});
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageConfirm(ctx: any) {
    try {
      ctx.body = await confirmMatchSuggestion(ctx.params.id, ctx.state.user);
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageReject(ctx: any) {
    try {
      ctx.body = await rejectMatchSuggestion(ctx.params.id, ctx.state.user);
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageCreateGroup(ctx: any) {
    try {
      ctx.status = 201;
      ctx.body = await createGroupFromSuggestion(
        ctx.params.id,
        ctx.request?.body ?? {},
        ctx.state.user,
      );
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },
};
