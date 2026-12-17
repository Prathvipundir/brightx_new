/* Server-safe list of resource routes (no React or icons), for static params and metadata. */

export const RESOURCE_META = {
  products: { singular: 'product', plural: 'Products' },
  categories: { singular: 'category', plural: 'Categories' },
  brands: { singular: 'brand', plural: 'Brands' },
  attributes: { singular: 'attribute', plural: 'Product attributes' },
  inventory: { singular: 'stock level', plural: 'Inventory' },
  movements: { singular: 'stock movement', plural: 'Stock movements' },
  warehouses: { singular: 'warehouse', plural: 'Warehouses' },
  customers: { singular: 'customer', plural: 'Customers' },
  orders: { singular: 'order', plural: 'Orders' },
  payments: { singular: 'payment', plural: 'Payments' },
  shipments: { singular: 'shipment', plural: 'Shipments' },
  returns: { singular: 'return', plural: 'Returns & refunds' },
  coupons: { singular: 'discount', plural: 'Coupons & promotions' },
  loyalty: { singular: 'points entry', plural: 'Loyalty' },
  'loyalty-tiers': { singular: 'tier', plural: 'Loyalty tiers' },
  'loyalty-rules': { singular: 'earning rule', plural: 'Earning rules' },
  reviews: { singular: 'review', plural: 'Reviews & ratings' },
  seo: { singular: 'SEO entry', plural: 'SEO' },
  redirects: { singular: 'redirect', plural: 'Redirects' },
  campaigns: { singular: 'campaign', plural: 'Marketing campaigns' },
  cms: { singular: 'page', plural: 'Website pages' },
  integrations: { singular: 'integration', plural: 'Integrations' },
  'shipping-carriers': { singular: 'carrier', plural: 'Shipping carriers' },
  'notification-templates': { singular: 'template', plural: 'Notification templates' },
  users: { singular: 'team member', plural: 'Users & roles' },
  roles: { singular: 'role', plural: 'Roles & permissions' },
  'audit-logs': { singular: 'log entry', plural: 'Audit logs' },
} as const;

export type ResourceKey = keyof typeof RESOURCE_META;

export const RESOURCE_KEYS = Object.keys(RESOURCE_META) as ResourceKey[];

export const isResourceKey = (value: string): value is ResourceKey => value in RESOURCE_META;
