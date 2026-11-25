export type ApiDetail = { field?: string; message?: string };

export type ApiSuccess = {
  reference: string;
  createdAt: string;
};

export class SubmissionApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: ApiDetail[] = [],
  ) {
    super(message);
    this.name = 'SubmissionApiError';
  }
}

const MESSAGES: Record<number, string> = {
  400: 'Check your answers and try again.',
  403: 'We could not verify this submission. Please refresh the page and try again.',
  413: 'Your photos are too large. Try fewer or smaller photos.',
  415: 'One of the photos is not a supported format.',
  429: 'Too many submissions in a short time. Please wait a moment and try again.',
  502: 'The feedback service is temporarily unavailable. Please try again.',
  503: 'We could not send your feedback right now. Your answers are saved on this device.',
};

const MAX_ATTEMPTS = 2;
const ATTEMPT_TIMEOUT_MS = 20_000;

export function apiOrigin(): string {
  const configured = import.meta.env.VITE_API_ORIGIN as string | undefined;
  if (configured) return configured.replace(/\/$/, '');
  return import.meta.env.DEV ? 'http://127.0.0.1:8090' : '';
}

export async function submitSubmission(
  data: Record<string, unknown>,
  files: File[],
  turnstileToken = '',
  signal?: AbortSignal,
): Promise<ApiSuccess> {
  const form = new FormData();
  form.append('data', JSON.stringify(data));
  form.append('turnstileToken', turnstileToken);
  form.append('website', String(data.website ?? ''));
  if (data.src) form.append('src', String(data.src));
  files.forEach((file) => form.append('images', file, file.name));

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });

    try {
      const response = await fetch(`${apiOrigin()}/api/public/submissions`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: { code?: string; message?: string; details?: ApiDetail[] };
      };

      if (!response.ok) {
        throw new SubmissionApiError(
          response.status,
          payload.error?.code ?? 'REQUEST_FAILED',
          payload.error?.message ?? MESSAGES[response.status] ?? 'Something went wrong.',
          payload.error?.details ?? [],
        );
      }

      return payload as ApiSuccess;
    } catch (error) {
      if (error instanceof SubmissionApiError) throw error;
      if (signal?.aborted || attempt === MAX_ATTEMPTS) {
        const code = error instanceof DOMException && error.name === 'AbortError'
          ? 'NETWORK_TIMEOUT'
          : 'NETWORK_ERROR';
        throw new SubmissionApiError(503, code, MESSAGES[503]);
      }
    } finally {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  throw new SubmissionApiError(503, 'NETWORK_ERROR', MESSAGES[503]);
}
