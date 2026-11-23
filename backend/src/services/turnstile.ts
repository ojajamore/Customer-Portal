import { ApiError } from './errors';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 8000;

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

export default { verifyTurnstile, TurnstileError };
