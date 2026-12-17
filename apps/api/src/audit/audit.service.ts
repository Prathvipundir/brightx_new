import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@brightxstain/database';
import type { AuthUser } from '../common/auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AuditEntry {
  actor?: Pick<AuthUser, 'id' | 'name' | 'kind'> | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  label?: string | null;
  changes?: unknown;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

const SENSITIVE = /password|secret|token|apikey|api_key|signature/i;

/** Removes secrets and truncates long strings before a payload is stored. */
export function sanitise(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[…]';
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitise(item, depth + 1));
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        SENSITIVE.test(key) ? '[redacted]' : sanitise(item, depth + 1),
      ]),
    );
  }
  if (typeof value === 'string' && value.length > 500) return `${value.slice(0, 497)}…`;
  return value;
}

/** Field-level diff between two records (top-level keys present in `after`). */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const key of Object.keys(after)) {
    if (key === 'updatedAt' || key === 'createdAt') continue;
    const from = before[key];
    const to = after[key];
    if (JSON.stringify(from) !== JSON.stringify(to)) {
      changes.push({ field: key, from: sanitise(from), to: sanitise(to) });
    }
  }
  return changes;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Writes an audit entry. Pass a transaction client to make the entry part of
   * the same transaction as the change; otherwise failures are logged, not thrown,
   * so auditing never breaks the request it describes.
   */
  async record(entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    const data: Prisma.AuditLogUncheckedCreateInput = {
      actorId: entry.actor?.kind === 'STAFF' ? entry.actor.id : null,
      actorName: entry.actor?.name ?? 'System',
      actorKind: entry.actor?.kind ?? 'SYSTEM',
      action: entry.action,
      resource: entry.resource,
      resourceId: entry.resourceId ?? null,
      label: entry.label?.slice(0, 200) ?? null,
      changes: (sanitise(entry.changes ?? []) ?? []),
      ip: entry.ip ?? null,
      userAgent: entry.userAgent?.slice(0, 400) ?? null,
      requestId: entry.requestId ?? null,
    };
    if (tx) {
      await tx.auditLog.create({ data });
      return;
    }
    try {
      await this.prisma.auditLog.create({ data });
    } catch (error) {
      this.logger.error({ err: error, entry: data }, 'Failed to write audit log');
    }
  }
}
