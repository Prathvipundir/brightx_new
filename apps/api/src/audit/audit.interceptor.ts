import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { type Observable, tap } from 'rxjs';
import {
  AUDIT_ACTION,
  AUDIT_RESOURCE,
  SKIP_AUDIT,
} from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import { AuditService } from './audit.service.js';

const VERBS: Record<string, string> = {
  POST: 'create',
  PUT: 'update',
  PATCH: 'update',
  DELETE: 'delete',
};

/**
 * Records every successful staff mutation (POST/PUT/PATCH/DELETE) with the
 * sanitised request body. Handlers that write richer entries themselves (for
 * example with a field-level diff) use @SkipAudit().
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser; id?: string }>();
    const verb = VERBS[request.method];
    const targets = [context.getHandler(), context.getClass()];
    if (
      !verb ||
      request.user?.kind !== 'STAFF' ||
      this.reflector.getAllAndOverride<boolean>(SKIP_AUDIT, targets)
    ) {
      return next.handle();
    }

    const resource =
      this.reflector.getAllAndOverride<string>(AUDIT_RESOURCE, targets) ??
      routePath(request).split('/').filter((part) => part && !part.startsWith(':') && part !== 'v1' && part !== 'api')[0] ??
      'unknown';
    const action = this.reflector.getAllAndOverride<string>(AUDIT_ACTION, targets) ?? verb;
    const user = request.user;

    return next.handle().pipe(
      tap((result: unknown) => {
        const record = (result && typeof result === 'object' ? result : {}) as Record<string, unknown>;
        const params = request.params as Record<string, string | undefined>;
        const resourceId = params['id'] ?? (typeof record['id'] === 'string' ? record['id'] : undefined);
        const label =
          ['name', 'title', 'number', 'code', 'email', 'path', 'fromPath', 'sku']
            .map((key) => record[key])
            .find((value): value is string => typeof value === 'string');
        void this.audit.record({
          actor: user,
          action,
          resource,
          resourceId,
          label,
          changes: request.body ?? {},
          ip: request.ip,
          userAgent: request.headers['user-agent'],
          requestId: request.id,
        });
      }),
    );
  }
}

/** Express route pattern of the request, e.g. `/api/v1/orders/:id`. */
function routePath(request: { route?: unknown }): string {
  const route = request.route as { path?: unknown } | undefined;
  return typeof route?.path === 'string' ? route.path : '';
}
