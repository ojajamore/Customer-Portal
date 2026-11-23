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

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = adminApiUrl(path, options.params);

  const token = options.anonymous ? null : window.localStorage.getItem(TOKEN_KEY);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.payload !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(url.toString(), {
    method: options.method ?? 'GET',
    headers,
    body: options.payload === undefined ? undefined : JSON.stringify(options.payload),
    credentials: 'omit',
    signal: options.signal,
  });

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = null;
    }
  }

  if (response.status === 401 && !options.anonymous) handleUnauthorized();

  if (!response.ok) {
    const failure = body as {
      error?: { code?: string; message?: string; details?: unknown[] };
    } | null;
    throw new HttpError(
      response.status,
      failure?.error?.code ?? 'REQUEST_FAILED',
      failure?.error?.message ?? `Request failed with status ${response.status}`,
      failure?.error?.details ?? [],
    );
  }

  return body as T;
}
