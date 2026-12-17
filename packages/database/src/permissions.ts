/**
 * Permission catalogue for staff roles. A role's `permissions` JSON maps each
 * module to the actions it allows. Shared by the seed and the API guard.
 */
export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete'] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const MODULE_PERMISSIONS = [
  'dashboard',
  'products',
  'categories',
  'brands',
  'attributes',
  'pricing',
  'gst',
  'inventory',
  'warehouses',
  'customers',
  'orders',
  'payments',
  'shipments',
  'returns',
  'refunds',
  'coupons',
  'loyalty',
  'reviews',
  'notifications',
  'marketing',
  'cms',
  'seo',
  'reports',
  'settings',
  'integrations',
  'users',
  'roles',
  'audit-logs',
] as const;
export type PermissionModule = (typeof MODULE_PERMISSIONS)[number];
