import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { PermissionAction, PermissionModule } from '@brightxstain/database';
import type { Request } from 'express';
import type { AccessRule, AuthUser } from './auth.types.js';

export const ACCESS_RULE = 'access:rule';

/**
 * Routes require an authenticated user by default (secure by default). These
 * decorators relax or tighten that per route or per controller.
 */

/** No authentication. */
export const Public = () => SetMetadata(ACCESS_RULE, { type: 'public' } satisfies AccessRule);

/** Authentication is optional: `request.user` is set when a valid token is sent. */
export const OptionalAuth = () =>
  SetMetadata(ACCESS_RULE, { type: 'optional' } satisfies AccessRule);

/** Signed-in customers only. */
export const CustomerOnly = () =>
  applyDecorators(
    SetMetadata(ACCESS_RULE, { type: 'customer' } satisfies AccessRule),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid access token' }),
    ApiForbiddenResponse({ description: 'Only customer accounts can use this endpoint' }),
  );

/** Staff with the given module permission (or any staff when omitted). */
export const StaffOnly = (module?: PermissionModule, action: PermissionAction = 'view') =>
  applyDecorators(
    SetMetadata(ACCESS_RULE, {
      type: 'staff',
      permission: module ? { module, action } : undefined,
    } satisfies AccessRule),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid access token' }),
    ApiForbiddenResponse({
      description: module
        ? `Requires the "${module}:${action}" permission`
        : 'Staff accounts only',
    }),
  );

/** Any signed-in user (staff or customer). */
export const Authenticated = () =>
  applyDecorators(
    SetMetadata(ACCESS_RULE, { type: 'authenticated' } satisfies AccessRule),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid access token' }),
  );

/** Injects the authenticated user. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser | undefined =>
    context.switchToHttp().getRequest<Request & { user?: AuthUser }>().user,
);

/** Audit metadata for the AuditInterceptor. */
export const AUDIT_RESOURCE = 'audit:resource';
export const AUDIT_ACTION = 'audit:action';
export const SKIP_AUDIT = 'audit:skip';

/** Names the resource recorded in audit logs for a controller's mutations. */
export const AuditResource = (resource: string) => SetMetadata(AUDIT_RESOURCE, resource);
/** Overrides the verb recorded (default: create/update/delete from the HTTP method). */
export const AuditAction = (action: string) => SetMetadata(AUDIT_ACTION, action);
/** Skips automatic auditing (the handler records its own entry). */
export const SkipAudit = () => SetMetadata(SKIP_AUDIT, true);
