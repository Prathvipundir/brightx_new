/*
 * Domain model for the BrightX admin. Records are loaded from the BrightX API and mapped
 * into these shapes by `lib/api/adapters.ts`: money is in rupees, enums are lower-case with
 * dashes (PARTIALLY_SHIPPED becomes 'partially-shipped') and every record has a string `id`.
 */

export type ActiveStatus = 'active' | 'inactive';

export interface ProductVariant {
  id: string;
  sku: string;
  title: string;
  colour: string;
  size: string;
  price: number;
  mrp: number;
  cost: number;
  status: ActiveStatus;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  sku: string;
  brandId: string;
  categoryId: string;
  subcategory: string;
  status: 'active' | 'draft' | 'archived';
  /** Price, MRP and cost of the first variant (the one edited from the product form). */
  variantId: string;
  price: number;
  mrp: number;
  cost: number;
  variants: ProductVariant[];
  gstRateId: string;
  taxRate: number;
  hsnCode: string;
  weight: number;
  sizeLabel: string;
  colours: string[];
  sizes: string[];
  tags: string[];
  badges: string[];
  highlights: string[];
  image: string;
  images: { url: string; alt: string }[];
  description: string;
  featured: boolean;
  rating: number;
  reviewCount: number;
  stock: number;
  seoTitle: string;
  seoDescription: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parentId: string;
  tagline: string;
  description: string;
  status: 'active' | 'hidden';
  sortOrder: number;
  showInMenu: boolean;
  image: string;
  productCount: number;
  seoTitle: string;
  seoDescription: string;
  createdAt: string;
  updatedAt: string;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  country: string;
  founded: number;
  website: string;
  contactEmail: string;
  commission: number;
  tagline: string;
  description: string;
  image: string;
  status: ActiveStatus;
  featured: boolean;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Attribute {
  id: string;
  name: string;
  code: string;
  type: 'select' | 'swatch' | 'text' | 'number' | 'boolean';
  values: string[];
  filterable: boolean;
  required: boolean;
  categoryIds: string[];
  status: ActiveStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  type: 'fulfilment' | 'store' | 'returns' | 'third-party';
  address: string;
  city: string;
  state: string;
  pincode: string;
  manager: string;
  phone: string;
  capacity: number;
  cutoffTime: string;
  isDefault: boolean;
  priority: number;
  status: ActiveStatus;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItem {
  id: string;
  productId: string;
  variantId: string;
  sku: string;
  variantTitle: string;
  warehouseId: string;
  onHand: number;
  reserved: number;
  reorderPoint: number;
  reorderQty: number;
  bin: string;
  /** Unit cost of the variant, in rupees. */
  cost: number;
  createdAt: string;
  updatedAt: string;
}

export type MovementType =
  | 'receipt'
  | 'sale'
  | 'adjustment'
  | 'transfer-in'
  | 'transfer-out'
  | 'return'
  | 'reserve'
  | 'release';

export interface StockMovement {
  id: string;
  productId: string;
  variantId: string;
  sku: string;
  warehouseId: string;
  type: MovementType;
  quantity: number;
  reference: string;
  note: string;
  by: string;
  createdAt: string;
  updatedAt: string;
}

export interface Address {
  id?: string;
  label: string;
  name: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
}

export interface Note {
  id: string;
  text: string;
  by: string;
  at: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  gender: 'female' | 'male' | 'non-binary' | 'unspecified';
  birthday: string;
  city: string;
  state: string;
  status: 'active' | 'blocked';
  segment: 'new' | 'regular' | 'vip' | 'at-risk';
  tierId: string;
  points: number;
  totalSpent: number;
  ordersCount: number;
  marketingOptIn: boolean;
  smsOptIn: boolean;
  whatsappOptIn: boolean;
  registered: boolean;
  referralCode: string;
  tags: string[];
  /** Addresses and notes are filled in when the customer's page is opened. */
  addresses: Address[];
  notes: Note[];
  source: 'organic' | 'instagram' | 'google' | 'referral' | 'marketplace';
  createdAt: string;
  updatedAt: string;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'partially-shipped'
  | 'shipped'
  | 'out-for-delivery'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type PaymentStatus =
  | 'pending'
  | 'authorized'
  | 'paid'
  | 'partially-refunded'
  | 'refunded'
  | 'failed';
export type PaymentMethod = 'upi' | 'card' | 'netbanking' | 'cod' | 'wallet';

export interface OrderLine {
  id?: string;
  productId: string;
  variantId: string;
  name: string;
  variantTitle: string;
  sku: string;
  image: string;
  price: number;
  quantity: number;
}

export interface TimelineEvent {
  at: string;
  label: string;
  by: string;
  note?: string;
}

export interface Order {
  /** API id (UUID): used in links. */
  id: string;
  /** Customer-facing order number, e.g. BX-100001. */
  number: string;
  customerId: string;
  customerName: string;
  email: string;
  channel: 'web' | 'app' | 'pos' | 'marketplace';
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  lines: OrderLine[];
  itemCount: number;
  subtotal: number;
  discount: number;
  shipping: number;
  codFee: number;
  giftWrapFee: number;
  pointsDiscount: number;
  tax: number;
  total: number;
  refunded: number;
  couponCode: string;
  warehouseId: string;
  shippingAddress: Address;
  cancelReason: string;
  deliveredAt: string;
  /** Timeline and notes are filled in when the order's page is opened. */
  timeline: TimelineEvent[];
  notes: Note[];
  invoices: { id: string; number: string; type: string; total: number; issuedAt: string }[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  /** Payment provider key, e.g. razorpay or cod. */
  gatewayId: string;
  type: 'payment' | 'refund';
  method: PaymentMethod | 'original' | 'store-credit' | 'bank-transfer';
  amount: number;
  refundedAmount: number;
  fee: number;
  status:
    | 'captured'
    | 'authorized'
    | 'pending'
    | 'failed'
    | 'refunded'
    | 'partially-refunded'
    | 'processed';
  reference: string;
  reason: string;
  failureReason: string;
  settledAt: string;
  createdAt: string;
  updatedAt: string;
}

export type ShipmentStatus =
  | 'label-created'
  | 'picked-up'
  | 'in-transit'
  | 'out-for-delivery'
  | 'delivered'
  | 'rto'
  | 'exception'
  | 'cancelled';

export interface Shipment {
  id: string;
  orderId: string;
  orderNumber: string;
  carrierId: string;
  warehouseId: string;
  awb: string;
  service: 'surface' | 'express' | 'same-day';
  status: ShipmentStatus;
  packages: number;
  weight: number;
  cost: number;
  codAmount: number;
  eta: string;
  shippedAt: string;
  deliveredAt: string;
  events: { at: string; status: string; location: string; description: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface ReturnRequest {
  id: string;
  number: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  lines: { productId: string; name: string; quantity: number; price: number }[];
  reason: string;
  resolution: 'refund' | 'store-credit';
  status: 'requested' | 'approved' | 'rejected' | 'in-transit' | 'received' | 'refunded' | 'closed';
  refundAmount: number;
  condition: 'unknown' | 'resellable' | 'damaged';
  customerComment: string;
  staffNote: string;
  rejectionReason: string;
  notes: Note[];
  createdAt: string;
  updatedAt: string;
}

export interface Coupon {
  id: string;
  kind: 'coupon' | 'automatic';
  code: string;
  name: string;
  description: string;
  type: 'percent' | 'fixed' | 'free-shipping';
  /** Percent for percentage discounts, rupees for fixed ones. */
  value: number;
  minOrder: number;
  maxDiscount: number;
  usageLimit: number;
  perCustomerLimit: number;
  used: number;
  discountGiven: number;
  revenue: number;
  appliesTo: 'all' | 'categories' | 'brands';
  categoryIds: string[];
  brandIds: string[];
  firstOrderOnly: boolean;
  combinable: boolean;
  startsAt: string;
  endsAt: string;
  /** 'scheduled' and 'expired' are worked out from the dates of an enabled coupon. */
  status: 'active' | 'scheduled' | 'expired' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyTier {
  id: string;
  name: string;
  minSpend: number;
  /** Points per ₹100 spent. */
  earnRate: number;
  pointsExpiryMonths: number;
  perks: string[];
  sortOrder: number;
  members: number;
  status: ActiveStatus;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyRule {
  id: string;
  name: string;
  trigger: 'order' | 'signup' | 'birthday' | 'review' | 'referral';
  points: number;
  multiplier: number;
  description: string;
  status: ActiveStatus;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyTransaction {
  id: string;
  customerId: string;
  type: 'earn' | 'redeem' | 'adjust' | 'expire' | 'reverse';
  points: number;
  balanceAfter: number;
  reason: string;
  orderId: string;
  by: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Review {
  id: string;
  productId: string;
  customerId: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  variantLabel: string;
  status: 'pending' | 'approved' | 'rejected' | 'flagged';
  verifiedPurchase: boolean;
  helpful: number;
  reply: string;
  repliedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SeoEntry {
  id: string;
  path: string;
  entityType: 'page' | 'product' | 'category' | 'brand' | 'blog';
  name: string;
  metaTitle: string;
  metaDescription: string;
  canonical: string;
  robots: 'index,follow' | 'noindex,follow' | 'noindex,nofollow';
  ogImage: string;
  keywords: string[];
  includeInSitemap: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Redirect {
  id: string;
  from: string;
  to: string;
  type: '301' | '302';
  hits: number;
  status: ActiveStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface Campaign {
  id: string;
  name: string;
  channel: 'email' | 'sms' | 'whatsapp' | 'push';
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'cancelled' | 'failed';
  /** Customer segments to target; empty means every subscribed customer. */
  segments: string[];
  tierIds: string[];
  audienceTags: string[];
  subject: string;
  content: string;
  templateName: string;
  couponCode: string;
  url: string;
  scheduledAt: string;
  startedAt: string;
  completedAt: string;
  targeted: number;
  sent: number;
  failed: number;
  skipped: number;
  owner: string;
  createdAt: string;
  updatedAt: string;
}

/** Section types the storefront knows how to render. */
export type CmsSectionType =
  | 'hero'
  | 'categories'
  | 'product-rail'
  | 'story'
  | 'benefits'
  | 'collections'
  | 'testimonials'
  | 'newsletter';

export interface CmsSection {
  id: string;
  type: CmsSectionType;
  visible: boolean;
  settings: Record<string, unknown>;
}

export interface CmsPage {
  id: string;
  title: string;
  slug: string;
  type: 'home' | 'landing' | 'content' | 'blog';
  status: 'published' | 'draft' | 'scheduled';
  author: string;
  excerpt: string;
  sections: CmsSection[];
  seoTitle: string;
  seoDescription: string;
  publishAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationField {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  secret?: boolean;
  public?: boolean;
  placeholder?: string;
  help?: string;
  options?: { value: string; label: string }[];
}

export interface Integration {
  /** The integration key, e.g. razorpay. */
  id: string;
  name: string;
  category: string;
  description: string;
  docsUrl: string;
  sandboxNotes: string;
  webhookUrl: string;
  fields: IntegrationField[];
  operations: { key: string; label: string; description: string; manual?: boolean }[];
  enabled: boolean;
  mode: 'sandbox' | 'live';
  status: string;
  config: Record<string, unknown>;
  /** Secret values are never sent to the browser: null means not set, a string is a mask. */
  secrets: Record<string, string | null>;
  credentialError: string;
  lastTestedAt: string;
  lastTestMessage: string;
  lastSyncAt: string;
  lastError: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingCarrier {
  id: string;
  name: string;
  code: string;
  trackingUrl: string;
  services: string[];
  codSupported: boolean;
  maxWeightKg: number;
  baseRate: number;
  ratePer500g: number;
  codFee: number;
  priority: number;
  status: 'enabled' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

export interface NotificationTemplate {
  id: string;
  name: string;
  event: string;
  channel: 'email' | 'sms' | 'whatsapp' | 'push' | 'in-app';
  locale: string;
  subject: string;
  body: string;
  status: ActiveStatus;
  createdAt: string;
  updatedAt: string;
}

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete';

export interface Role {
  id: string;
  name: string;
  description: string;
  permissions: Record<string, PermissionAction[]>;
  system: boolean;
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  roleId: string;
  department: string;
  status: 'active' | 'invited' | 'suspended';
  twoFactor: boolean;
  lastActiveAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  resource: string;
  recordId: string;
  recordLabel: string;
  changes: FieldChange[];
  ip: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminNotification {
  id: string;
  kind: 'order' | 'stock' | 'return' | 'review' | 'integration' | 'payment';
  title: string;
  body: string;
  href: string;
  at: string;
  read: boolean;
}

export interface GstRate {
  id: string;
  name: string;
  rate: number;
}

/** Store configuration, as the API's `/config` groups (money in rupees). */
export type SystemSettings = Record<string, Record<string, unknown>>;
