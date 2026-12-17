import type {
  AdminNotification,
  AdminUser,
  Attribute,
  AuditLog,
  Brand,
  Campaign,
  Category,
  CmsPage,
  Coupon,
  Customer,
  GstRate,
  Integration,
  InventoryItem,
  LoyaltyRule,
  LoyaltyTier,
  LoyaltyTransaction,
  NotificationTemplate,
  Order,
  Payment,
  Product,
  Redirect,
  ReturnRequest,
  Review,
  Role,
  SeoEntry,
  Shipment,
  ShippingCarrier,
  StockMovement,
  SystemSettings,
  Warehouse,
} from './types';

/** Everything the admin has loaded from the API, keyed by collection. */
export interface Database {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  attributes: Attribute[];
  inventory: InventoryItem[];
  movements: StockMovement[];
  warehouses: Warehouse[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
  shipments: Shipment[];
  returns: ReturnRequest[];
  coupons: Coupon[];
  'loyalty-tiers': LoyaltyTier[];
  'loyalty-rules': LoyaltyRule[];
  loyalty: LoyaltyTransaction[];
  reviews: Review[];
  seo: SeoEntry[];
  redirects: Redirect[];
  campaigns: Campaign[];
  cms: CmsPage[];
  integrations: Integration[];
  'shipping-carriers': ShippingCarrier[];
  'notification-templates': NotificationTemplate[];
  users: AdminUser[];
  roles: Role[];
  'audit-logs': AuditLog[];
  'gst-rates': GstRate[];
  notifications: AdminNotification[];
  settings: SystemSettings;
}

export type CollectionKey = Exclude<keyof Database, 'settings' | 'notifications'>;

export const COLLECTION_KEYS: CollectionKey[] = [
  'products',
  'categories',
  'brands',
  'attributes',
  'inventory',
  'movements',
  'warehouses',
  'customers',
  'orders',
  'payments',
  'shipments',
  'returns',
  'coupons',
  'loyalty-tiers',
  'loyalty-rules',
  'loyalty',
  'reviews',
  'seo',
  'redirects',
  'campaigns',
  'cms',
  'integrations',
  'shipping-carriers',
  'notification-templates',
  'users',
  'roles',
  'audit-logs',
  'gst-rates',
];

export function emptyDb(): Database {
  const db = Object.fromEntries(COLLECTION_KEYS.map((key) => [key, []])) as unknown as Database;
  db.notifications = [];
  db.settings = {};
  return db;
}
