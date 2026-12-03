import formidable from 'formidable';
import {
  getAnalyticsOverview,
  getFeedbackAnalytics,
  getProductsAnalytics,
} from '../../../services/analytics';
import { enqueueAlert } from '../../../services/alerts';
import { getContract } from '../../../services/contract';
import { recordAudit } from '../../../services/audit';
import { ApiError, errorBody, toApiError } from '../../../services/errors';
import { createSubmission } from '../../../services/intake';
import {
  addSubmissionNote,
  changeSubmissionPriority,
  changeSubmissionStatus,
  deleteSubmission,
  getSubmissionDetail,
  setSubmissionSpam,
} from '../../../services/manage-detail';
import { listSubmissions } from '../../../services/manage-list';
import { getManageOptions } from '../../../services/manage-options';
import { exportSubmissionsCsv } from '../../../services/reports';
import { enqueueMatch } from '../../../services/matcher';
import { verifyTurnstile } from '../../../services/turnstile';
import { validateFields } from '../../../services/validation';

const parseData = (value: unknown): any => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const parseMultipart = (
  ctx: any,
): Promise<{ fields: Record<string, string>; files: any[] }> =>
  new Promise((resolve, reject) => {
    const contract = getContract();
    const form = new formidable.IncomingForm({
      maxFiles: contract.limits.images.max,
      maxFileSize: contract.limits.images.maxBytesEach,
      maxFieldsSize: contract.limits.request.maxBytes,
      multiples: true,
    });

    form.parse(ctx.req, (error: any, fields: any, files: any) => {
      if (error) {
        const tooLarge = /maxFileSize|maxFieldsSize|maxFiles|larger than|exceed/i.test(
          error?.message ?? '',
        );
        reject(
          tooLarge
            ? new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Submission payload is too large')
            : new ApiError(400, 'INVALID_MULTIPART', 'Invalid multipart submission'),
        );
        return;
      }

      const flatFields = Object.fromEntries(
        Object.entries(fields ?? {}).map(([key, value]) => [
          key,
          Array.isArray(value) ? value[0] : value,
        ]),
      ) as Record<string, string>;
      const images = Object.values(files ?? {}).flat() as any[];
      resolve({ fields: flatFields, files: images });
    });
  });

export default {
  async manageList(ctx: any) {
    try {
      ctx.body = await listSubmissions(ctx.query ?? {});
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async exportReport(ctx: any) {
    try {
      const result = await exportSubmissionsCsv(ctx.query ?? {});
      const from = result.meta.from?.slice(0, 10) ?? 'all';
      const to = result.meta.to?.slice(0, 10) ?? 'all';
      await recordAudit(
        'report.export',
        'api::submission.submission',
        'reports-export',
        `Exported ${result.meta.count} rows from ${from} to ${to} (truncated=${result.meta.truncated})`,
        ctx.state?.user,
      );
      ctx.status = 200;
      ctx.type = 'text/csv; charset=utf-8';
      ctx.set('Content-Disposition', `attachment; filename="submissions-${from}-to-${to}.csv"`);
      ctx.set('Cache-Control', 'no-store');
      ctx.set('X-Export-Count', String(result.meta.count));
      ctx.set('X-Export-Truncated', result.meta.truncated ? 'true' : 'false');
      ctx.body = `\uFEFF${result.csv}`;
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async analyticsOverview(ctx: any) {
    try {
      ctx.body = await getAnalyticsOverview();
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async productsAnalytics(ctx: any) {
    try {
      ctx.body = await getProductsAnalytics();
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async feedbackAnalytics(ctx: any) {
    try {
      ctx.body = await getFeedbackAnalytics();
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageOptions(ctx: any) {
    ctx.body = getManageOptions();
  },

  async manageDetail(ctx: any) {
    try {
      ctx.body = await getSubmissionDetail(ctx.params.id);
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageStatus(ctx: any) {
    try {
      ctx.body = await changeSubmissionStatus(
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

  async managePriority(ctx: any) {
    try {
      ctx.body = await changeSubmissionPriority(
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

  async manageSpam(ctx: any) {
    try {
      ctx.body = await setSubmissionSpam(ctx.params.id, ctx.request?.body ?? {}, ctx.state.user);
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageNote(ctx: any) {
    try {
      ctx.status = 201;
      ctx.body = await addSubmissionNote(ctx.params.id, ctx.request?.body ?? {}, ctx.state.user);
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async manageDelete(ctx: any) {
    try {
      ctx.body = await deleteSubmission(ctx.params.id, ctx.state.user);
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },

  async intake(ctx: any) {
    try {
      const contract = getContract();
      const contentLength = Number(ctx.get('content-length'));
      if (Number.isFinite(contentLength) && contentLength > contract.limits.request.maxBytes) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Submission payload is too large');
      }

      const { fields, files } = await parseMultipart(ctx);
      const data = parseData(fields.data);
      const sourceInput = ctx.query.src ?? fields.src ?? data?.src;

      if (data && typeof data === 'object' && !Array.isArray(data)) delete data.src;

      if (fields.website || data?.website) {
        const { prefix } = contract.reference;
        ctx.status = 201;
        ctx.body = {
          reference: `${prefix}-${new Date().getUTCFullYear()}-000000`,
          createdAt: new Date().toISOString(),
        };
        return;
      }

      const token = fields.turnstileToken ?? ctx.get('cf-turnstile-response');
      const forwarded = ctx.get('x-forwarded-for');
      const remoteip = forwarded?.split(',')[0].trim() || ctx.ip;
      await verifyTurnstile(token, remoteip);

      validateFields(data, data?.type);
      if (files.length > contract.limits.images.max) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Too many submission images');
      }

      const result = await createSubmission(data, sourceInput, files);
      ctx.status = 201;
      ctx.body = { reference: result.reference, createdAt: result.createdAt };

      if (!result.replayed) {
        void enqueueMatch({
          documentId: result.documentId,
          type: result.type,
          productName: result.productName,
          brand: result.brand,
          category: result.category,
        });
        if (result.alert) {
          void enqueueAlert({
            reference: result.reference,
            type: result.type,
            priority: result.priority,
          });
        }
      }
    } catch (error) {
      const apiError = toApiError(error);
      ctx.status = apiError.status;
      ctx.body = errorBody(apiError);
    }
  },
};
