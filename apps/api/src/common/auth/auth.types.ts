import type { PermissionAction, PermissionModule } from '@brightxstain/database';

export type UserKind = 'STAFF' | 'CUSTOMER';

/** Claims carried by an access token. */
export interface AccessTokenPayload {
  sub: string;
  kind: UserKind;
  email: string;
  name: string;
  /** Staff only. */
  roleId?: string;
  /** Customers only. */
  customerId?: string;
}

/** The authenticated principal attached to `request.user`. */
export interface AuthUser {
  id: string;
  kind: UserKind;
  email: string;
  name: string;
  roleId?: string;
  customerId?: string;
}

export interface RequiredPermission {
  module: PermissionModule;
  action: PermissionAction;
}

export type AccessRule =
  | { type: 'public' }
  | { type: 'optional' }
  | { type: 'authenticated' }
  | { type: 'customer' }
  | { type: 'staff'; permission?: RequiredPermission };
