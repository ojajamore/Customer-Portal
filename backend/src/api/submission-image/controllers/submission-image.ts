import { ApiError, errorBody, toApiError } from '../../../services/errors';
import { deleteStoredImage, imageHeaders, readStoredImage } from '../../../services/images';

const findImage = async (imageId: string): Promise<any> =>
  strapi.documents('api::submission-image.submission-image').findOne({
    documentId: imageId,
    fields: ['storagePath', 'mimeType', 'removedAt'],
  });

export default {
  async stream(ctx: any) {
    try {
      const image = await findImage(ctx.params.imageId);
      if (!image || image.removedAt) {
        throw new ApiError(404, 'NOT_FOUND', 'Image not found');
      }

      const bytes = await readStoredImage(image.storagePath);
      for (const [name, value] of Object.entries(imageHeaders(image.mimeType))) {
        ctx.set(name, value);
      }
      ctx.body = bytes;
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async remove(ctx: any) {
    try {
      const image = await findImage(ctx.params.imageId);
      if (!image || image.removedAt) {
        throw new ApiError(404, 'NOT_FOUND', 'Image not found');
      }

      await deleteStoredImage(image.storagePath);
      await strapi.db.transaction(async () => {
        await strapi.documents('api::submission-image.submission-image').update({
          documentId: ctx.params.imageId,
          data: { removedAt: new Date().toISOString() } as any,
        });
        await strapi.documents('api::audit-log.audit-log').create({
          data: {
            action: 'image.remove',
            entityType: 'api::submission-image.submission-image',
            entityId: ctx.params.imageId,
            summary: `Removed image ${ctx.params.imageId} (${ctx.state.user?.email ?? 'manager'})`,
          },
        });
      });

      ctx.status = 204;
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },
};
