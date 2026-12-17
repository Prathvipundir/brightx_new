import {
  MODULE_PERMISSIONS,
  PERMISSION_ACTIONS,
  type PermissionAction,
  type PermissionModule,
} from '@brightxstain/database';

export type PermissionMap = Partial<Record<PermissionModule, PermissionAction[]>>;

/** True when the role's permission map allows `action` on `module`. */
export function hasPermission(
  permissions: unknown,
  module: PermissionModule,
  action: PermissionAction,
): boolean {
  if (!permissions || typeof permissions !== 'object') return false;
  const actions = (permissions as Record<string, unknown>)[module];
  return Array.isArray(actions) && actions.includes(action);
}

/**
 * Validates and normalises a permission map from user input: unknown modules
 * and actions are rejected, duplicates removed, and any write action implies `view`.
 */
export function normalisePermissions(input: Record<string, string[]>): {
  permissions: PermissionMap;
  errors: string[];
} {
  const errors: string[] = [];
  const permissions: PermissionMap = {};
  for (const [module, actions] of Object.entries(input)) {
    if (!(MODULE_PERMISSIONS as readonly string[]).includes(module)) {
      errors.push(`Unknown module "${module}"`);
      continue;
    }
    if (!Array.isArray(actions)) {
      errors.push(`Permissions for "${module}" must be a list`);
      continue;
    }
    const valid = new Set<PermissionAction>();
    for (const action of actions) {
      if ((PERMISSION_ACTIONS as readonly string[]).includes(action)) {
        valid.add(action as PermissionAction);
      } else {
        errors.push(`Unknown action "${action}" for "${module}"`);
      }
    }
    if (valid.size) {
      valid.add('view');
      permissions[module as PermissionModule] = PERMISSION_ACTIONS.filter((a) => valid.has(a));
    }
  }
  return { permissions, errors };
}
