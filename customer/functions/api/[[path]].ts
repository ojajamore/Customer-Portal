type Env = {
  API_UPSTREAM_ORIGIN?: string;
};

type Context = {
  request: Request;
  env: Env;
  params: { path?: string[] };
};

const omittedRequestHeaders = new Set([
  'connection',
  'content-length',
  'host',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
]);

const omittedResponseHeaders = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'set-cookie',
  'transfer-encoding',
]);

export async function onRequest(context: Context): Promise<Response> {
  const upstream = (context.env.API_UPSTREAM_ORIGIN || 'https://mo-lenovo.tailc2c0a0.ts.net').replace(/\/$/, '');
  const path = context.params.path?.join('/') ?? '';
  const url = new URL(`${upstream}/api/${path}${context.request.url.includes('?') ? `?${context.request.url.split('?').slice(1).join('?')}` : ''}`);

  const headers = new Headers();
  for (const [name, value] of context.request.headers) {
    if (!omittedRequestHeaders.has(name.toLowerCase())) headers.set(name, value);
  }
  headers.set('x-forwarded-proto', 'https');

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(url, {
      method: context.request.method,
      headers,
      body: ['GET', 'HEAD'].includes(context.request.method)
        ? undefined
        : await context.request.arrayBuffer(),
      redirect: 'manual',
    });
  } catch {
    return Response.json(
      { error: { code: 'UPSTREAM_UNAVAILABLE', message: 'The feedback service is temporarily unavailable.' } },
      { status: 502, headers: { 'content-type': 'application/json' } },
    );
  }

  const responseHeaders = new Headers();
  for (const [name, value] of upstreamResponse.headers) {
    if (!omittedResponseHeaders.has(name.toLowerCase())) responseHeaders.set(name, value);
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}
