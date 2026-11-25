export const TOKEN_KEY = 'yvos.admin.jwt';
export const USER_KEY = 'yvos.admin.user';

type Params = Record<string, string | number | boolean | undefined>;

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  params?: Params;
  payload?: unknown;
  signal?: AbortSignal;
  anonymous?: boolean;
};

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: unknown[] = [],
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function adminApiUrl(path: string, params: Params = {}): URL {
  const origin = import.meta.env.DEV ? 'http://127.0.0.1:8091' : window.location.origin;
  const url = new URL(path, origin);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) url.searchParams.set(key, String(value));
  });
  return url;
}

export function clearAdminSession(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

function handleUnauthorized(): void {
  clearAdminSession();
  if (!window.location.pathname.endsWith('/login')) window.location.assign('/login');
}

const buildHeaders = (options: RequestOptions): Record<string, string> => {
  const token = options.anonymous ? null : window.localStorage.getItem(TOKEN_KEY);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.payload !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
};

const parseBody = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

const throwFailure = async (response: Response): Promise<never> => {
  const body = (await parseBody(response)) as {
    error?: { code?: string; message?: string; details?: unknown[] };
  } | null;
  throw new HttpError(
    response.status,
    body?.error?.code ?? 'REQUEST_FAILED',
    body?.error?.message ?? `Request failed with status ${response.status}`,
    body?.error?.details ?? [],
  );
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await fetch(adminApiUrl(path, options.params).toString(), {
    method: options.method ?? 'GET',
    headers: buildHeaders(options),
    body: options.payload === undefined ? undefined : JSON.stringify(options.payload),
    credentials: 'omit',
    signal: options.signal,
  });
  if (response.status === 401 && !options.anonymous) handleUnauthorized();
  if (!response.ok) await throwFailure(response);
  return (await parseBody(response)) as T;
}

const filenameFromDisposition = (value: string | null): string | undefined =>
  value?.match(/filename="?([^"]+)"?/i)?.[1];

export async function downloadFile(
  path: string,
  options: RequestOptions = {},
): Promise<{ blob: Blob; filename?: string; headers: Headers }> {
  const headers = buildHeaders(options);
  delete headers.Accept;
  const response = await fetch(adminApiUrl(path, options.params).toString(), {
    method: options.method ?? 'GET',
    headers,
    credentials: 'omit',
    signal: options.signal,
  });
  if (response.status === 401 && !options.anonymous) handleUnauthorized();
  if (!response.ok) await throwFailure(response);
  return {
    blob: await response.blob(),
    filename: filenameFromDisposition(response.headers.get('Content-Disposition')),
    headers: response.headers,
  };
}
