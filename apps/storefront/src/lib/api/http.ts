import { env } from '@/env';

/** Public API base, e.g. https://api.example.com/api/v1 */
export const API_URL = env.NEXT_PUBLIC_API_URL.replace(/\/+$/, '');

/** Server-side requests may use a private network address (API_INTERNAL_URL). */
function baseUrl(): string {
  if (typeof window === 'undefined') return (process.env.API_INTERNAL_URL ?? API_URL).replace(/\/+$/, '');
  return API_URL;
}

/** An error response from the API, with its human-readable message. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
  cartToken?: string | null;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function messageOf(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const message = (body as { message: unknown }).message;
    if (Array.isArray(message)) return message.join('. ');
    if (typeof message === 'string' && message) return message;
  }
  if (status === 429) return 'Too many attempts. Please wait a minute and try again.';
  if (status >= 500) return 'Something went wrong on our side. Please try again.';
  return `Request failed (${status})`;
}

/** Calls the API and parses JSON. Throws ApiError for non-2xx responses and network failures. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<{ data: T; headers: Headers }> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.cartToken) headers['x-cart-token'] = options.cartToken;

  const url = `${baseUrl()}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      cache: 'no-store',
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    if (typeof window === 'undefined') {
      // Server only: name the URL and the network cause (e.g. ECONNREFUSED) in build and server logs.
      const cause = (error as { cause?: { code?: string; message?: string } }).cause;
      console.error(`[api] Could not reach ${url}: ${cause?.code ?? cause?.message ?? (error as Error).message}`);
    }
    throw new ApiError('We could not reach the store. Check your connection and try again.', 0);
  }
  const text = response.status === 204 ? '' : await response.text();
  let body: unknown = undefined;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!response.ok) throw new ApiError(messageOf(body, response.status), response.status, body);
  return { data: body as T, headers: response.headers };
}

/** GET returning just the body. */
export async function apiGet<T>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
  return (await apiRequest<T>(path, options)).data;
}

/** Message to show for any error thrown by an API call. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Something went wrong. Please try again.';
}

/** Query string from defined values. */
export function qs(params: Record<string, string | number | boolean | null | undefined | string[]>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) search.set(key, value.join(','));
    } else search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
