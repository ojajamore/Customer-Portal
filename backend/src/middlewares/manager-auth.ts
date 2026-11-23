import { ApiError, errorBody } from '../services/errors';

const isEnabled = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
};

const allowList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

const forbidden = (ctx: any, message: string) => {
  const error = new ApiError(403, 'FORBIDDEN', message);
  ctx.status = error.status;
  ctx.body = errorBody(error);
};

const verifyManager = async (ctx: any): Promise<any> => {
  if (isEnabled(process.env.REQUIRE_TAILSCALE_IDENTITY, true)) {
    const header = process.env.TAILSCALE_IDENTITY_HEADER || 'Tailscale-User-Login';
    const identity = ctx.get(header)?.trim();
    if (!identity) throw new Error('missing identity');

    const emails = allowList(process.env.MANAGER_EMAILS);
    if (emails.length && !emails.includes(identity.toLowerCase())) {
      throw new Error('identity not allowed');
    }
  }

  const authorization = ctx.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) throw new Error('missing token');

  const payload: any = await strapi.plugin('users-permissions').service('jwt').verify(token);
  const id = Number(payload?.id ?? payload?.userId ?? payload?.sub);
  if (!id) throw new Error('invalid token');

  const user: any = await strapi.db.query('plugin::users-permissions.user').findOne({
    where: { id },
    populate: ['role'],
  });
  if (!user || user.role?.name !== 'Manager' || user.role?.type !== 'manager') {
    throw new Error('manager role required');
  }

  return user;
};

export default () => async (ctx: any, next: any) => {
  if (!ctx.path?.startsWith('/api/manage/')) return next();

  try {
    ctx.state.user = await verifyManager(ctx);
    return await next();
  } catch {
    forbidden(ctx, 'Manager access required');
  }
};
