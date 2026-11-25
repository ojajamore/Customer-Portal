import { ApiError } from './errors';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 8000;
const SMOKE_MODES = ['true', '1', 'yes', 'on'];
const LOOPBACK_IPS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

export type TurnstileDetail = {
  field: string;
  message: string;
};

export class TurnstileError extends ApiError {
  constructor(readonly details: TurnstileDetail[]) {
    super(403, 'TURNSTILE_FAILED', 'Turnstile verification failed', details);
    this.name = 'TurnstileError';
  }
}

export const verifyTurnstile = async (token: unknown, remoteip?: string): Promise<void> => {
  if (smokeTokenAllowed(token, remoteip)) return;

  const secret = process.env.TURNSTILE_SECRET_KEY;

  if (!secret || secret.startsWith('REPLACE_WITH_') || typeof token !== 'string' || !token) {
    throw new TurnstileError([
      { field: 'turnstileToken', message: 'Turnstile verification failed' },
    ]);
  }

  const form = new URLSearchParams({ secret, response: token });
  if (remoteip) form.append('remoteip', remoteip);

  let payload: { success?: unknown; 'error-codes'?: unknown };
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`siteverify returned ${response.status}`);
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new TurnstileError([
      { field: 'turnstileToken', message: 'Turnstile verification unavailable' },
    ]);
  }

  if (payload?.success !== true) {
    throw new TurnstileError([
      { field: 'turnstileToken', message: 'Turnstile verification failed' },
    ]);
  }
};

const smokeTokenAllowed = (token: unknown, remoteip?: string): boolean => {
  const mode = process.env.SMOKE_TEST_MODE?.trim().toLowerCase();
  const expected = process.env.SMOKE_TEST_TOKEN;
  return (
    typeof mode === 'string' &&
    SMOKE_MODES.includes(mode) &&
    Boolean(expected) &&
    typeof token === 'string' &&
    token === expected &&
    typeof remoteip === 'string' &&
    LOOPBACK_IPS.includes(remoteip.trim())
  );
};

export default { verifyTurnstile, TurnstileError };
