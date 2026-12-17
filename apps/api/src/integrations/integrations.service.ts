import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Integration, IntegrationMode, IntegrationTrigger, Prisma } from '@brightxstain/database';
import { paginate, skipTake } from '../common/dto/pagination.dto.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type AdapterContext,
  type IntegrationAdapter,
  IntegrationError,
  type OperationResult,
  str,
} from './adapter.js';
import { margAdapter } from './adapters/marg.adapter.js';
import { ga4Adapter, merchantCenterAdapter, metaAdapter, searchConsoleAdapter } from './adapters/analytics.adapters.js';
import { sendgridAdapter, twilioAdapter, webPushAdapter, whatsappAdapter } from './adapters/messaging.adapters.js';
import { razorpayAdapter } from './adapters/razorpay.adapter.js';
import { shiprocketAdapter } from './adapters/shiprocket.adapter.js';
import { tallyAdapter } from './adapters/tally.adapter.js';
import { integrationFetch } from './http.js';
import { maskSecret, redact, SecretBox } from './secrets.js';
import { toText } from '../common/utils/text.js';

export const ADAPTERS: IntegrationAdapter[] = [
  razorpayAdapter,
  shiprocketAdapter,
  margAdapter,
  tallyAdapter,
  ga4Adapter,
  searchConsoleAdapter,
  merchantCenterAdapter,
  metaAdapter,
  whatsappAdapter,
  twilioAdapter,
  sendgridAdapter,
  webPushAdapter,
];

/** Exponential backoff for retries: 1, 4, 16, 64 minutes … capped at 6 hours. Pure. */
export function retryDelayMs(attempt: number): number {
  return Math.min(6 * 3_600_000, 60_000 * 4 ** Math.max(0, attempt - 1));
}

/**
 * Optional per-operation hooks: `prepare` builds the input for scheduled runs,
 * `apply` writes the result back into our data. Retries go through `apply` too.
 */
export interface OperationHandler {
  prepare?: () => Promise<Record<string, unknown> | null>;
  apply?: (output: Record<string, unknown>, input: Record<string, unknown>) => Promise<Partial<OperationResult> | void>;
}

export type Listener = (integration: Integration) => void | Promise<void>;

@Injectable()
export class IntegrationsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IntegrationsService.name);
  private readonly box: SecretBox;
  private readonly handlers = new Map<string, OperationHandler>();
  private readonly listeners: Listener[] = [];
  /** Test hook: replaces global fetch for adapter HTTP calls. */
  fetchImpl: typeof fetch = (...args) => fetch(...args);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {
    this.box = new SecretBox(this.config.get('INTEGRATION_ENCRYPTION_KEY', { infer: true }));
  }

  async onApplicationBootstrap(): Promise<void> {
    // Make sure every adapter has a row, so status and history work from day one.
    for (const adapter of ADAPTERS) {
      await this.prisma.integration.upsert({ where: { key: adapter.key }, update: {}, create: { key: adapter.key } }).catch(() => undefined);
    }
    for (const row of await this.prisma.integration.findMany().catch(() => [])) await this.notify(row);
  }

  adapter(key: string): IntegrationAdapter {
    const adapter = ADAPTERS.find((a) => a.key === key);
    if (!adapter) throw new NotFoundException(`Unknown integration "${key}"`);
    return adapter;
  }

  registerHandler(key: string, operation: string, handler: OperationHandler): void {
    this.handlers.set(`${key}:${operation}`, handler);
  }

  /** Called whenever an integration's settings change (and at boot). */
  onChange(listener: Listener): void {
    this.listeners.push(listener);
  }

  /* ------------------------------- Reading ------------------------------ */

  async list() {
    const rows = await this.prisma.integration.findMany();
    return ADAPTERS.map((adapter) => this.view(adapter, rows.find((r) => r.key === adapter.key)));
  }

  async get(key: string) {
    const adapter = this.adapter(key);
    const row = await this.prisma.integration.findUnique({ where: { key } });
    const [lastRuns, errorCount] = await Promise.all([
      this.prisma.integrationRun.findMany({ where: { integrationKey: key }, orderBy: { startedAt: 'desc' }, take: 5 }),
      this.prisma.integrationLog.count({ where: { integrationKey: key, level: 'ERROR', createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
    ]);
    return { ...this.view(adapter, row), recentRuns: lastRuns, errorsLast24h: errorCount };
  }

  private view(adapter: IntegrationAdapter, row: Integration | null | undefined) {
    let credentials: Record<string, string> = {};
    let credentialError: string | null = null;
    try {
      credentials = this.box.decrypt(row?.credentials);
    } catch {
      credentialError = 'Stored credentials cannot be decrypted (was INTEGRATION_ENCRYPTION_KEY changed?). Re-enter them.';
    }
    const config = (row?.config ?? {}) as Record<string, unknown>;
    const apiUrl = this.config.get('API_PUBLIC_URL', { infer: true }).replace(/\/+$/, '');
    const prefix = this.config.get('API_PREFIX', { infer: true });
    return {
      key: adapter.key,
      name: adapter.name,
      category: adapter.category,
      description: adapter.description,
      docsUrl: adapter.docsUrl,
      sandbox: adapter.sandbox,
      webhookUrl: adapter.webhookPath ? `${apiUrl}/${prefix}/v1${adapter.webhookPath}` : null,
      fields: adapter.fields,
      operations: adapter.operations,
      enabled: row?.enabled ?? false,
      mode: row?.mode ?? 'SANDBOX',
      status: row?.status ?? 'NOT_CONFIGURED',
      config,
      /** Which secrets are set, masked. Values are never returned. */
      secrets: Object.fromEntries(adapter.fields.filter((f) => f.secret).map((f) => [f.key, maskSecret(credentials[f.key])])),
      credentialError,
      lastTestedAt: row?.lastTestedAt ?? null,
      lastTestMessage: row?.lastTestMessage ?? null,
      lastSyncAt: row?.lastSyncAt ?? null,
      lastError: row?.lastError ?? null,
      updatedAt: row?.updatedAt ?? null,
      updatedByName: row?.updatedByName ?? null,
    };
  }

  /** Public, non-secret ids for enabled integrations (GA4, Meta Pixel, GSC token, VAPID key). */
  async publicConfig(): Promise<Record<string, Record<string, unknown>>> {
    const rows = await this.prisma.integration.findMany({ where: { enabled: true } });
    const result: Record<string, Record<string, unknown>> = {};
    for (const row of rows) {
      const adapter = ADAPTERS.find((a) => a.key === row.key);
      if (!adapter) continue;
      const config = row.config as Record<string, unknown>;
      const fields = adapter.fields.filter((f) => f.public && !f.secret && str(config[f.key]));
      if (fields.length) result[row.key] = { ...Object.fromEntries(fields.map((f) => [f.key, config[f.key]])), mode: row.mode };
    }
    return result;
  }

  /** Decrypted settings for internal use (never sent to clients). */
  async resolve(key: string): Promise<{ row: Integration; config: Record<string, unknown>; credentials: Record<string, string> } | null> {
    const row = await this.prisma.integration.findUnique({ where: { key } });
    if (!row) return null;
    return { row, config: row.config as Record<string, unknown>, credentials: this.box.decrypt(row.credentials) };
  }

  async isActive(key: string): Promise<boolean> {
    const row = await this.prisma.integration.findUnique({ where: { key }, select: { enabled: true, status: true } });
    return Boolean(row?.enabled && row.status !== 'ERROR' && row.status !== 'NOT_CONFIGURED');
  }

  /* ------------------------------- Writing ------------------------------ */

  /**
   * Saves settings. Secret fields: a non-empty value replaces the stored one,
   * `null` clears it, omitted keeps it. Any change sets status back to
   * CONFIGURED until the connection is tested again.
   */
  async update(
    key: string,
    input: { enabled?: boolean; mode?: IntegrationMode; config?: Record<string, unknown>; secrets?: Record<string, string | null> },
    actorName: string,
  ) {
    const adapter = this.adapter(key);
    const row = await this.prisma.integration.upsert({ where: { key }, update: {}, create: { key } });
    const config = { ...(row.config as Record<string, unknown>) };
    for (const [field, value] of Object.entries(input.config ?? {})) {
      const spec = adapter.fields.find((f) => f.key === field);
      if (!spec || spec.secret) throw new BadRequestException(`Unknown setting "${field}"`);
      config[field] = this.coerce(spec.type, value, spec.label);
    }
    let credentials: Record<string, string>;
    try {
      credentials = this.box.decrypt(row.credentials);
    } catch {
      credentials = {};
    }
    for (const [field, value] of Object.entries(input.secrets ?? {})) {
      const spec = adapter.fields.find((f) => f.key === field);
      if (!spec?.secret) throw new BadRequestException(`Unknown secret "${field}"`);
      if (value === null) delete credentials[field];
      else if (value.trim()) credentials[field] = value.trim();
    }
    const missing = adapter.fields.filter((f) => f.required && !(f.secret ? credentials[f.key] : str(config[f.key]))).map((f) => f.label);
    const enabled = input.enabled ?? row.enabled;
    if (enabled && missing.length) throw new UnprocessableEntityException(`Fill in ${missing.join(', ')} before enabling`);
    const updated = await this.prisma.integration.update({
      where: { key },
      data: {
        enabled,
        mode: input.mode ?? row.mode,
        config: config as Prisma.InputJsonValue,
        credentials: Object.keys(credentials).length ? this.box.encrypt(credentials) : null,
        status: missing.length ? 'NOT_CONFIGURED' : enabled ? 'CONFIGURED' : 'DISABLED',
        lastError: null,
        updatedByName: actorName,
      },
    });
    await this.log(key, null, 'INFO', `Settings updated by ${actorName}`, {
      enabled,
      mode: updated.mode,
      changedConfig: Object.keys(input.config ?? {}),
      changedSecrets: Object.keys(input.secrets ?? {}),
    });
    await this.notify(updated);
    return this.get(key);
  }

  private coerce(type: string, value: unknown, label: string): unknown {
    if (value === null || value === undefined || value === '') return type === 'boolean' ? false : '';
    switch (type) {
      case 'boolean':
        return value === true || value === 'true';
      case 'number': {
        const n = Number(value);
        if (!Number.isFinite(n)) throw new BadRequestException(`${label} must be a number`);
        return n;
      }
      case 'json':
        if (typeof value === 'string') {
          try {
            JSON.parse(value);
          } catch {
            throw new BadRequestException(`${label} must be valid JSON`);
          }
          return value;
        }
        return JSON.stringify(value);
      case 'url':
        try {
          new URL(toText(value));
        } catch {
          throw new BadRequestException(`${label} must be a URL`);
        }
        return toText(value).trim();
      default:
        if (typeof value !== 'string' || value.length > 20_000) throw new BadRequestException(`${label} must be text`);
        return value.trim();
    }
  }

  private async notify(row: Integration) {
    for (const listener of this.listeners) {
      try {
        await listener(row);
      } catch (error) {
        this.logger.error({ err: error, integration: row.key }, 'Integration change listener failed');
      }
    }
  }

  /* ------------------------------ Running ------------------------------- */

  /** Tests the connection with the saved settings and records the outcome. */
  async test(key: string, actorName: string) {
    const adapter = this.adapter(key);
    const run = await this.startRun(key, 'connection.test', 'TEST', {}, actorName, 1);
    const started = Date.now();
    let ok = false;
    let message: string;
    try {
      const ctx = await this.context(key, run.id);
      const result = await adapter.testConnection(ctx);
      ok = result.ok;
      message = result.message;
    } catch (error) {
      message = error instanceof IntegrationError || error instanceof Error ? error.message : 'Connection test failed';
    }
    await this.prisma.integrationRun.update({
      where: { id: run.id },
      data: { status: ok ? 'SUCCEEDED' : 'FAILED', message: message.slice(0, 1000), finishedAt: new Date(), durationMs: Date.now() - started, itemsTotal: 1, itemsSucceeded: ok ? 1 : 0, itemsFailed: ok ? 0 : 1 },
    });
    const row = await this.prisma.integration.findUniqueOrThrow({ where: { key } });
    const updated = await this.prisma.integration.update({
      where: { key },
      data: {
        lastTestedAt: new Date(),
        lastTestMessage: message.slice(0, 500),
        lastError: ok ? null : message.slice(0, 1000),
        status: ok ? (row.enabled ? 'CONNECTED' : 'DISABLED') : 'ERROR',
      },
    });
    if (!ok) await this.log(key, run.id, 'ERROR', `Connection test failed: ${message}`.slice(0, 500));
    await this.notify(updated);
    return { ok, message, runId: run.id };
  }

  /**
   * Runs an operation and records it in the sync history. Failures marked
   * retryable are retried with exponential backoff by the retry job.
   * Throws when the integration is not enabled or the operation fails
   * (callers that must not fail use `runQuietly`).
   */
  async run(key: string, operation: string, input: Record<string, unknown>, options: { trigger: IntegrationTrigger; actorName?: string; retryOfId?: string; attempt?: number; requireEnabled?: boolean } = { trigger: 'MANUAL' }) {
    const adapter = this.adapter(key);
    const spec = adapter.operations.find((o) => o.key === operation);
    if (!spec || !adapter.run) throw new BadRequestException(`${adapter.name} has no operation "${operation}"`);
    const row = await this.prisma.integration.findUnique({ where: { key } });
    if ((options.requireEnabled ?? true) && !row?.enabled) throw new UnprocessableEntityException(`${adapter.name} is not enabled`);

    const handler = this.handlers.get(`${key}:${operation}`);
    let runInput = input;
    if (!Object.keys(runInput).length && handler?.prepare) {
      const prepared = await handler.prepare();
      if (prepared === null) return null; // nothing to do
      runInput = prepared;
    }
    const run = await this.startRun(key, operation, options.trigger, runInput, options.actorName ?? 'System', options.attempt ?? 1, options.retryOfId);
    const started = Date.now();
    try {
      const ctx = await this.context(key, run.id);
      const result = await adapter.run(ctx, operation, runInput);
      const applied = handler?.apply && result.output ? await handler.apply(result.output, runInput) : undefined;
      const final = { ...result, ...(applied ?? {}) };
      const failed = final.itemsFailed ?? 0;
      const succeeded = final.itemsSucceeded ?? Math.max(0, (final.itemsTotal ?? 0) - failed);
      const status = failed > 0 ? (succeeded > 0 ? 'PARTIAL' : 'FAILED') : 'SUCCEEDED';
      const finished = await this.prisma.integrationRun.update({
        where: { id: run.id },
        data: {
          status,
          itemsTotal: final.itemsTotal ?? succeeded + failed,
          itemsSucceeded: succeeded,
          itemsFailed: failed,
          message: final.message.slice(0, 1000),
          finishedAt: new Date(),
          durationMs: Date.now() - started,
        },
      });
      await this.prisma.integration.update({ where: { key }, data: { lastSyncAt: new Date(), ...(status === 'SUCCEEDED' ? { lastError: null } : {}) } });
      return { run: finished, output: final.output ?? {} };
    } catch (error) {
      const retryable = error instanceof IntegrationError ? error.retryable : false;
      const attempt = options.attempt ?? 1;
      const willRetry = retryable && attempt < run.maxAttempts;
      const message = (error as Error).message.slice(0, 1000);
      await this.prisma.integrationRun.update({
        where: { id: run.id },
        data: {
          status: 'FAILED',
          message,
          retryable: willRetry,
          nextRetryAt: willRetry ? new Date(Date.now() + retryDelayMs(attempt)) : null,
          finishedAt: new Date(),
          durationMs: Date.now() - started,
          itemsFailed: 1,
        },
      });
      await this.log(key, run.id, 'ERROR', `${spec.label} failed: ${message}`.slice(0, 500), error instanceof IntegrationError ? (error.details) : undefined);
      await this.prisma.integration.update({ where: { key }, data: { lastError: message } });
      throw error;
    }
  }

  /** Like `run`, for event-driven calls: never throws, skips disabled integrations. */
  async runQuietly(key: string, operation: string, input: Record<string, unknown>) {
    if (!(await this.isActive(key))) return null;
    try {
      return await this.run(key, operation, input, { trigger: 'EVENT' });
    } catch {
      return null; // recorded in the run history; retried if retryable
    }
  }

  /** Retries a failed run now (manual) with the same input. */
  async retry(runId: string, actorName: string) {
    const run = await this.prisma.integrationRun.findUnique({ where: { id: runId } });
    if (!run) throw new NotFoundException('Run not found');
    if (run.status !== 'FAILED' && run.status !== 'PARTIAL') throw new BadRequestException('Only failed runs can be retried');
    if (run.operation === 'connection.test') return this.test(run.integrationKey, actorName);
    await this.prisma.integrationRun.update({ where: { id: runId }, data: { retryable: false, nextRetryAt: null } });
    try {
      return await this.run(run.integrationKey, run.operation, run.input as Record<string, unknown>, {
        trigger: 'RETRY',
        actorName,
        retryOfId: run.id,
        attempt: Math.min(run.attempt + 1, run.maxAttempts),
      });
    } catch (error) {
      throw new UnprocessableEntityException((error as Error).message);
    }
  }

  /** Job: retries runs whose backoff has elapsed. */
  async retryDue(): Promise<number> {
    const due = await this.prisma.integrationRun.findMany({
      where: { status: 'FAILED', retryable: true, nextRetryAt: { lte: new Date() } },
      orderBy: { nextRetryAt: 'asc' },
      take: 20,
    });
    for (const run of due) {
      const { count } = await this.prisma.integrationRun.updateMany({ where: { id: run.id, retryable: true }, data: { retryable: false, nextRetryAt: null } });
      if (!count) continue; // another instance took it
      await this.run(run.integrationKey, run.operation, run.input as Record<string, unknown>, {
        trigger: 'RETRY',
        retryOfId: run.id,
        attempt: run.attempt + 1,
      }).catch(() => undefined);
    }
    return due.length;
  }

  /** Job: runs scheduled operations of enabled integrations when they are due. */
  async runScheduled(): Promise<number> {
    let started = 0;
    const rows = await this.prisma.integration.findMany({ where: { enabled: true, status: { in: ['CONNECTED', 'CONFIGURED'] } } });
    for (const row of rows) {
      const adapter = ADAPTERS.find((a) => a.key === row.key);
      for (const op of adapter?.operations.filter((o) => o.everyMinutes) ?? []) {
        const last = await this.prisma.integrationRun.findFirst({
          where: { integrationKey: row.key, operation: op.key, trigger: 'SCHEDULED' },
          orderBy: { startedAt: 'desc' },
          select: { startedAt: true },
        });
        if (last && Date.now() - last.startedAt.getTime() < op.everyMinutes! * 60_000) continue;
        started += 1;
        await this.run(row.key, op.key, {}, { trigger: 'SCHEDULED' }).catch(() => undefined);
      }
    }
    return started;
  }

  /* ---------------------------- History / logs --------------------------- */

  async runs(query: { page: number; pageSize: number; key?: string; status?: string; operation?: string }) {
    const where: Prisma.IntegrationRunWhereInput = {
      integrationKey: query.key,
      status: query.status ? (query.status as never) : undefined,
      operation: query.operation,
    };
    const [rows, total] = await Promise.all([
      this.prisma.integrationRun.findMany({ where, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }], ...skipTake(query) }),
      this.prisma.integrationRun.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async runDetail(id: string) {
    const run = await this.prisma.integrationRun.findUnique({ where: { id }, include: { logs: { orderBy: { createdAt: 'asc' } } } });
    if (!run) throw new NotFoundException('Run not found');
    return run;
  }

  async logs(query: { page: number; pageSize: number; key?: string; level?: string }) {
    const where: Prisma.IntegrationLogWhereInput = { integrationKey: query.key, level: query.level ? (query.level as never) : undefined };
    const [rows, total] = await Promise.all([
      this.prisma.integrationLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...skipTake(query) }),
      this.prisma.integrationLog.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  /* ------------------------------ Internals ------------------------------ */

  private startRun(key: string, operation: string, trigger: IntegrationTrigger, input: Record<string, unknown>, actorName: string, attempt: number, retryOfId?: string) {
    return this.prisma.integrationRun.create({
      // Messages are not retried automatically: the notification/campaign records the failure and can be resent.
      data: { integrationKey: key, operation, trigger, input: input as Prisma.InputJsonValue, actorName, attempt, retryOfId, maxAttempts: operation === 'message.send' ? Math.max(1, attempt) : 5 },
    });
  }

  async log(key: string, runId: string | null, level: 'INFO' | 'WARN' | 'ERROR', message: string, details?: Record<string, unknown>) {
    await this.prisma.integrationLog
      .create({ data: { integrationKey: key, runId, level, message: message.slice(0, 500), details: details ? (redact(details) as Prisma.InputJsonValue) : undefined } })
      .catch((error: unknown) => this.logger.error({ err: error }, 'Could not write integration log'));
  }

  private async context(key: string, runId: string): Promise<AdapterContext> {
    const row = await this.prisma.integration.findUniqueOrThrow({ where: { key } });
    let credentials: Record<string, string>;
    try {
      credentials = this.box.decrypt(row.credentials);
    } catch {
      throw new IntegrationError('Stored credentials cannot be decrypted. Re-enter them.', false);
    }
    const config = row.config as Record<string, unknown>;
    const log = (level: 'INFO' | 'WARN' | 'ERROR', message: string, details?: Record<string, unknown>) => this.log(key, runId, level, message, details);
    return {
      key,
      mode: row.mode,
      config,
      credentials,
      log,
      http: (request) => integrationFetch(request, log, this.fetchImpl),
      require: (field) => {
        const value = str(credentials[field] ?? config[field]);
        if (!value) {
          const label = this.adapter(key).fields.find((f) => f.key === field)?.label ?? field;
          throw new IntegrationError(`${label} is not set`, false);
        }
        return value;
      },
    };
  }
}
