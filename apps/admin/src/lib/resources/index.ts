import {
  BarChart3,
  BellRing,
  CreditCard,
  History,
  LayoutDashboard,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import { Customer360 } from '@/components/modules/customer-360';
import { OrderDetail } from '@/components/modules/order-detail';
import {
  attributesResource,
  brandsResource,
  categoriesResource,
  productsResource,
} from './catalog';
import {
  customersResource,
  loyaltyResource,
  loyaltyRulesResource,
  loyaltyTiersResource,
  reviewsResource,
} from './customers';
import { inventoryResource, movementsResource, warehousesResource } from './inventory';
import type { ResourceKey } from './keys';
import {
  campaignsResource,
  cmsResource,
  couponsResource,
  redirectsResource,
  seoResource,
} from './marketing';
import { ordersResource, paymentsResource, returnsResource, shipmentsResource } from './sales';
import {
  auditResource,
  carriersResource,
  integrationsResource,
  rolesResource,
  templatesResource,
  usersResource,
} from './system';
import type { AnyResource } from './types';

const withComponent = <R extends { detail?: object }>(resource: R, component: unknown): R => ({
  ...resource,
  detail: { ...resource.detail, component },
});

export const RESOURCES: Record<ResourceKey, AnyResource> = {
  products: productsResource,
  categories: categoriesResource,
  brands: brandsResource,
  attributes: attributesResource,
  inventory: inventoryResource,
  movements: movementsResource,
  warehouses: warehousesResource,
  customers: withComponent(customersResource, Customer360),
  orders: withComponent(ordersResource, OrderDetail),
  payments: paymentsResource,
  shipments: shipmentsResource,
  returns: returnsResource,
  coupons: couponsResource,
  loyalty: loyaltyResource,
  'loyalty-tiers': loyaltyTiersResource,
  'loyalty-rules': loyaltyRulesResource,
  reviews: reviewsResource,
  seo: seoResource,
  redirects: redirectsResource,
  campaigns: campaignsResource,
  cms: cmsResource,
  integrations: integrationsResource,
  'shipping-carriers': carriersResource,
  'notification-templates': templatesResource,
  users: usersResource,
  roles: rolesResource,
  'audit-logs': auditResource,
} as unknown as Record<ResourceKey, AnyResource>;

export const getResource = (key: string): AnyResource | undefined => RESOURCES[key as ResourceKey];

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Other route prefixes that should highlight this item. */
  match?: string[];
  badge?: 'orders' | 'returns' | 'reviews' | 'stock' | 'integrations';
}

const nav = (
  resource: { key: string; plural: string; icon: LucideIcon; siblings?: { key: string }[] },
  label?: string,
  extra: Partial<NavItem> = {},
): NavItem => ({
  label: label ?? resource.plural,
  href: `/${resource.key}`,
  icon: resource.icon,
  match: resource.siblings?.map((s) => `/${s.key}`).filter((href) => href !== `/${resource.key}`),
  ...extra,
});

export const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', href: '/', icon: LayoutDashboard },
      {
        label: 'Reports & analytics',
        href: '/reports',
        icon: BarChart3,
      },
    ],
  },
  {
    label: 'Sales',
    items: [
      nav(ordersResource, 'Orders', { badge: 'orders' }),
      nav(paymentsResource, 'Payments', { icon: CreditCard }),
      nav(shipmentsResource, 'Shipping'),
      nav(returnsResource, 'Returns & refunds', { badge: 'returns' }),
    ],
  },
  {
    label: 'Catalog',
    items: [
      nav(productsResource),
      nav(categoriesResource),
      nav(brandsResource),
      nav(attributesResource, 'Attributes'),
    ],
  },
  {
    label: 'Inventory',
    items: [nav(inventoryResource, 'Stock levels', { badge: 'stock' }), nav(warehousesResource)],
  },
  {
    label: 'Customers',
    items: [
      nav(customersResource),
      nav(loyaltyResource, 'Loyalty'),
      nav(reviewsResource, 'Reviews', { badge: 'reviews' }),
    ],
  },
  {
    label: 'Marketing',
    items: [
      nav(couponsResource, 'Coupons & promotions'),
      nav(campaignsResource, 'Campaigns'),
      nav(seoResource, 'SEO'),
    ],
  },
  {
    label: 'Content',
    items: [
      nav(cmsResource, 'Website builder'),
      nav(templatesResource, 'Notification templates', { icon: BellRing }),
    ],
  },
  {
    label: 'Integrations',
    items: [
      { ...nav(integrationsResource, 'Connections'), match: [], badge: 'integrations' },
      { ...nav(carriersResource, 'Shipping carriers'), match: [] },
    ],
  },
  {
    label: 'Administration',
    items: [
      nav(usersResource, 'Users & roles'),
      { label: 'Audit logs', href: '/audit-logs', icon: History },
      { label: 'Settings', href: '/settings', icon: Settings },
    ],
  },
];
