import { IntegrationError, type HttpRequest, type HttpResponse } from './adapter.js';
import { redact } from './secrets.js';

/** 429 and 5xx (and network failures) are worth retrying; other 4xx are not. */
export const isRetryableStatus = (status: number) => status === 408 || status === 425 || status === 429 || status >= 500;

/**
 * fetch with a timeout, body encoding and error classification. Every call is
 * reported to `onLog` with secrets redacted.
 */
export async function integrationFetch<T>(
  request: HttpRequest,
  onLog: (level: 'INFO' | 'WARN' | 'ERROR', message: string, details: Record<string, unknown>) => Promise<void>,
  fetchImpl: typeof fetch = fetch,
): Promise<HttpResponse<T>> {
  const method = request.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json, text/xml;q=0.9, */*;q=0.8', ...request.headers };
  let body: RequestInit["body"];
  if (Buffer.isBuffer(request.body)) {
    body = new Uint8Array(request.body);
  } else if (request.body instanceof URLSearchParams) {
    body = request.body;
    headers['Content-Type'] ??= 'application/x-www-form-urlencoded';
  } else if (typeof request.body === 'string') {
    body = request.body;
  } else if (request.body !== undefined) {
    body = JSON.stringify(request.body);
    headers['Content-Type'] ??= 'application/json';
  }
  const target = safeUrl(request.url);
  const started = Date.now();
  let response: Response;
  try {
    response = await fetchImpl(request.url, { method, headers, body, signal: AbortSignal.timeout(request.timeoutMs ?? 15_000) });
  } catch (error) {
    const reason = (error as Error).name === 'TimeoutError' ? 'timed out' : (error as Error).message;
    await onLog('ERROR', `${method} ${target} failed: ${reason}`, { method, url: target });
    throw new IntegrationError(`Could not reach ${new URL(request.url).host}: ${reason}`, true);
  }
  const text = await response.text();
  let data: unknown = text;
  if ((response.headers.get('content-type') ?? '').includes('json') && text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  const ms = Date.now() - started;
  const ok = response.ok || (request.acceptStatus ?? []).includes(response.status);
  await onLog(ok ? 'INFO' : 'ERROR', `${method} ${target} → ${response.status} (${ms} ms)`, {
    method,
    url: target,
    status: response.status,
    durationMs: ms,
    request: Buffer.isBuffer(request.body) ? `<${request.body.length} bytes>` : typeof request.body === 'string' ? request.body.slice(0, 2000) : redact(request.body instanceof URLSearchParams ? Object.fromEntries(request.body) : request.body),
    response: redact(typeof data === 'string' ? data.slice(0, 2000) : data),
  });
  if (!ok) {
    throw new IntegrationError(
      `${new URL(request.url).host} responded ${response.status}: ${providerMessage(data)}`,
      isRetryableStatus(response.status),
      response.status,
    );
  }
  return { status: response.status, headers: response.headers, data: data as T, text };
}

/** URL without credentials-bearing query parameters. */
function safeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    for (const key of [...parsed.searchParams.keys()]) {
      if (/secret|token|key|password/i.test(key)) parsed.searchParams.set(key, '[redacted]');
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Best-effort human message from common provider error shapes. */
export function providerMessage(data: unknown): string {
  if (typeof data === 'string') return data.replace(/\s+/g, ' ').slice(0, 300) || 'no details';
  const get = (value: unknown, ...path: (string | number)[]): unknown =>
    path.reduce<unknown>((current, key) => (current && typeof current === 'object' ? (current as Record<string | number, unknown>)[key] : undefined), value);
  const candidates = [
    get(data, 'error', 'description'),
    get(data, 'error', 'message'),
    get(data, 'error', 'error_user_msg'),
    get(data, 'errors', 0, 'message'),
    get(data, 'error'),
    get(data, 'message'),
    get(data, 'error_description'),
    get(data, 'detail'),
  ];
  const found = candidates.find((c) => typeof c === 'string' && c.trim());
  return typeof found === 'string' ? found.slice(0, 300) : JSON.stringify(redact(data)).slice(0, 300);
}
