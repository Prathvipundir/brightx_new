import type { IntegrationMode } from '@brightxstain/database';
import { toText } from '../common/utils/text.js';

export type IntegrationCategory = 'PAYMENTS' | 'SHIPPING' | 'ERP' | 'ACCOUNTING' | 'ANALYTICS' | 'SEO' | 'MARKETING' | 'MESSAGING';

export interface FieldSpec {
  key: string;
  label: string;
  type: 'text' | 'url' | 'email' | 'number' | 'boolean' | 'select' | 'textarea' | 'json';
  /** Stored encrypted, never returned by the API. */
  secret?: boolean;
  required?: boolean;
  help?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  /** Safe to expose to the storefront (e.g. a GA4 measurement id). */
  public?: boolean;
}

export interface OperationSpec {
  key: string;
  label: string;
  description: string;
  /** Can be started from the admin screen. */
  manual: boolean;
  /** Runs periodically when the integration is enabled. */
  everyMinutes?: number;
}

export interface OperationResult {
  itemsTotal?: number;
  itemsSucceeded?: number;
  itemsFailed?: number;
  message: string;
  /** Extra data returned to the caller (e.g. an AWB). */
  output?: Record<string, unknown>;
}

export interface TestResult {
  ok: boolean;
  message: string;
  details?: Record<string, unknown>;
}

export interface HttpRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  /** Objects are sent as JSON; strings and URLSearchParams as-is. */
  body?: unknown;
  timeoutMs?: number;
  /** Do not throw on these statuses (e.g. 404 for lookups). */
  acceptStatus?: number[];
}

export interface HttpResponse<T = unknown> {
  status: number;
  headers: Headers;
  data: T;
  text: string;
}

export interface AdapterContext {
  key: string;
  mode: IntegrationMode;
  config: Record<string, unknown>;
  credentials: Record<string, string>;
  /** Logged, time-limited HTTP with retryable-error classification. */
  http<T = unknown>(request: HttpRequest): Promise<HttpResponse<T>>;
  log(level: 'INFO' | 'WARN' | 'ERROR', message: string, details?: Record<string, unknown>): Promise<void>;
  /** String config value or a clear error naming the missing field. */
  require(field: string): string;
}

export interface IntegrationAdapter {
  key: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  docsUrl: string;
  sandbox: { supported: boolean; notes: string };
  fields: FieldSpec[];
  operations: OperationSpec[];
  /** Webhook path relative to the API prefix, if the provider calls us. */
  webhookPath?: string;
  testConnection(ctx: AdapterContext): Promise<TestResult>;
  run?(ctx: AdapterContext, operation: string, input: Record<string, unknown>): Promise<OperationResult>;
}

/** Raised by adapters/HTTP; `retryable` decides whether the run is retried later. */
export class IntegrationError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const str = (value: unknown) => (typeof value === 'string' ? value.trim() : value === undefined || value === null ? '' : toText(value));
