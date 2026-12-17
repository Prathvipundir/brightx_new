'use client';

/**
 * Staff API client: bearer auth, single-use refresh-token rotation, JSON errors.
 * Money from the API is in paise; adapters convert to rupees for the UI.
 */
import { env } from '@/env';

export const API_URL = env.NEXT_PUBLIC_API_URL.replace(/\/+$/, '');
const SESSION_KEY = 'brightx-admin-session';

export interface StaffUser {
  id: string;
  kind: 'STAFF';
  email: string;
  name: string;
  roleId: string | null;
  roleName: string | null;
  permissions: Record<string, string[]>;
}

export interface StaffSession {
  accessToken: string;
  refreshToken: string;
  user: StaffUser;
}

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

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

/* ------------------------------- Session -------------------------------- */

let session: StaffSession | null | undefined;
const listeners = new Set<(value: StaffSession | null) => void>();

export function getSession(): StaffSession | null {
  if (session !== undefined) return session;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    session = raw ? (JSON.parse(raw) as StaffSession) : null;
  } catch {
    session = null;
  }
  return session;
}

export function setSession(next: StaffSession | null) {
  session = next;
  try {
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Private mode: the session lasts for this tab only.
  }
  listeners.forEach((listener) => listener(next));
}

export function onSessionChange(listener: (value: StaffSession | null) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/* ------------------------------- Requests ------------------------------- */

export type Query = Record<string, string | number | boolean | null | undefined | string[]>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  /** Return the raw text body (e.g. printable invoices). */
  text?: boolean;
  signal?: AbortSignal;
}

export function qs(query: Query = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

function messageOf(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const message = (body as { message: unknown }).message;
    if (Array.isArray(message)) return message.join('. ');
    if (typeof message === 'string' && message) return message;
  }
  if (status === 403) return 'Your role doesn’t allow this action.';
  if (status === 404) return 'That record no longer exists.';
  return `The server responded with an error (${status}).`;
}

async function send(path: string, options: RequestOptions, token: string | null): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}${qs(options.query)}`, {
      method: options.method ?? 'GET',
      headers: {
        accept: options.text ? 'text/html, text/plain, */*' : 'application/json',
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError('Can’t reach the API. Check that it is running and try again.', 0);
  }
}

let refreshing: Promise<boolean> | null = null;

/** Rotates the refresh token once, even when several requests hit 401 together. */
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const current = getSession();
    if (!current) return false;
    const response = await send('/auth/refresh', { method: 'POST', body: { refreshToken: current.refreshToken } }, null).catch(
      () => null,
    );
    if (!response?.ok) return false;
    const next = (await response.json()) as StaffSession;
    if (next.user?.kind !== 'STAFF') return false;
    setSession({ accessToken: next.accessToken, refreshToken: next.refreshToken, user: next.user });
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(path, options, getSession()?.accessToken ?? null);
  if (response.status === 401 && getSession()) {
    if (await refresh()) response = await send(path, options, getSession()?.accessToken ?? null);
    else {
      setSession(null);
      throw new ApiError('Your session has ended. Please sign in again.', 401);
    }
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!response.ok) {
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON.
    }
    throw new ApiError(messageOf(body, response.status), response.status, body);
  }
  if (options.text) return text as T;
  return (text ? JSON.parse(text) : undefined) as T;
}

export interface Paged<T> {
  data: T[];
  meta: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

/** Every row of a paginated list (pages of 100), capped so a huge table can't freeze the browser. */
export async function apiAll<T>(path: string, query: Query = {}, maxRows = 2000): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; rows.length < maxRows; page += 1) {
    const result = await api<Paged<T> | T[]>(path, { query: { ...query, page, pageSize: 100 } });
    if (Array.isArray(result)) return result;
    rows.push(...result.data);
    if (page >= result.meta.totalPages) break;
  }
  return rows;
}

/* --------------------------------- Auth --------------------------------- */

export async function staffLogin(email: string, password: string): Promise<StaffSession> {
  const result = await api<StaffSession>('/auth/staff/login', { method: 'POST', body: { email, password } });
  const next = { accessToken: result.accessToken, refreshToken: result.refreshToken, user: result.user };
  setSession(next);
  return next;
}

export async function staffLogout() {
  const current = getSession();
  if (current) await api('/auth/logout', { method: 'POST', body: { refreshToken: current.refreshToken } }).catch(() => undefined);
  setSession(null);
}

/** Can the signed-in staff member perform `action` in `module`? */
export function can(module: string, action: 'view' | 'create' | 'edit' | 'delete' = 'view'): boolean {
  const permissions = getSession()?.user.permissions;
  return Boolean(permissions?.[module]?.includes(action));
}

/** Rupees (UI) → paise (API). */
export const paise = (rupees: unknown) => Math.round(Number(rupees || 0) * 100);
/** Paise (API) → rupees (UI). */
export const rupees = (value: unknown) => Math.round(Number(value || 0)) / 100;
