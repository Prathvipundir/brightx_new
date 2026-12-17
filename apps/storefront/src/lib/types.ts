/**
 * Storefront view models. Data comes from the BrightXstain API; money is
 * converted from paise to rupees at the API boundary (lib/api/mappers.ts).
 */

export interface Category {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  image: string;
  subcategories: string[];
  productCount: number;
  seoTitle?: string | null;
  seoDescription?: string | null;
}

export interface Brand {
  slug: string;
  name: string;
  origin: string;
  founded: number | null;
  tagline: string;
  story: string;
  image: string;
  productCount: number;
  featured: boolean;
}

export type ProductBadge = 'New' | 'Bestseller' | 'Limited' | 'Exclusive' | 'Conscious' | (string & {});

export interface ColourOption {
  name: string;
  hex: string;
}

export interface ProductSpec {
  label: string;
  value: string;
}

/** A product as shown in listings and rails. */
export interface Product {
  id: string;
  slug: string;
  name: string;
  /** Brand slug. */
  brand: string;
  brandName: string;
  /** Category slug. */
  category: string;
  categoryName: string;
  subcategory: string;
  price: number;
  listPrice: number;
  mrp: number;
  saleEndsAt: string | null;
  rating: number;
  reviewCount: number;
  images: string[];
  badges: ProductBadge[];
  colours: ColourOption[];
  sizes: string[];
  unavailableSizes: string[];
  sizeLabel: string;
  stock: number;
  inStock: boolean;
  defaultVariantId: string | null;
  tags: string[];
  createdAt: string;
}

export interface Variant {
  id: string;
  sku: string;
  title: string;
  colour: string | null;
  colourHex: string | null;
  size: string | null;
  price: number;
  mrp: number;
  listPrice: number;
  saleEndsAt: string | null;
  available: number;
}

export interface ProductDetail extends Product {
  description: string;
  highlights: string[];
  specs: ProductSpec[];
  variants: Variant[];
  related: Product[];
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface Review {
  id: string;
  author: string;
  location: string;
  rating: number;
  title: string;
  body: string;
  date: string;
  verified: boolean;
  helpful: number;
  variant?: string | null;
  reply?: string | null;
}

export interface ReviewSummary {
  average: number;
  count: number;
  /** Counts for 5, 4, 3, 2 and 1 stars. */
  distribution: number[];
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/* ----------------------------------- Cart ---------------------------------- */

export interface CartLine {
  id: string;
  variantId: string;
  quantity: number;
  unitPrice: number;
  mrp: number;
  available: number;
  sku: string;
  title: string;
  colour: string | null;
  size: string | null;
  product: { id: string; slug: string; name: string; brand: string; brandSlug: string; image: string };
  issue: string | null;
  lineTotal: number;
}

export interface Totals {
  itemCount: number;
  subtotal: number;
  mrpTotal: number;
  couponCode: string | null;
  couponDiscount: number;
  pointsRedeemed: number;
  pointsDiscount: number;
  discountTotal: number;
  freeShipping: boolean;
  amountToFreeShipping: number;
  shipping: number;
  codFee: number;
  giftWrap: number;
  taxTotal: number;
  grandTotal: number;
  savings: number;
}

export interface Cart {
  id: string | null;
  items: CartLine[];
  couponCode: string | null;
  coupon: { code: string | null; valid: boolean; automatic: boolean; message: string | null };
  giftWrap: boolean;
  totals: Totals;
  hasIssues: boolean;
}

/* --------------------------------- Account --------------------------------- */

export interface Address {
  id: string;
  label: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export type AddressInput = Omit<Address, 'id' | 'isDefault'> & { isDefault?: boolean };

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  kind: 'CUSTOMER' | 'STAFF';
  customerId?: string | null;
}

export interface Profile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  birthday: string | null;
  gender: string | null;
  memberSince: string;
  newsletterOptIn: boolean;
  smsOptIn: boolean;
  whatsappOptIn: boolean;
  pointsBalance: number;
  tierName: string | null;
  ordersCount: number;
}

export interface PublicConfig {
  storeName: string;
  legalName: string;
  address: string;
  /** Social profile URLs. */
  social: string[];
  supportEmail: string;
  supportPhone: string;
  codEnabled: boolean;
  codLimit: number;
  codFee: number;
  freeShippingThreshold: number;
  flatShippingRate: number;
  expressShippingFee: number;
  giftWrapFee: number;
  minOrderValue: number;
  maxQuantityPerItem: number;
  returnWindowDays: number;
  pointValue: number;
  maxRedeemBps: number;
  minRedeemPoints: number;
  maintenance: { enabled: boolean; message: string };
  siteUrl: string;
  seo: { titleTemplate: string; defaultTitle: string; defaultDescription: string; defaultOgImage: string; allowIndexing: boolean };
  referral: { enabled: boolean; refereePoints: number; referrerPoints: number };
}
