import type {
  Brand,
  Cart,
  CartLine,
  Category,
  Paged,
  Product,
  ProductDetail,
  PublicConfig,
  Review,
  ReviewSummary,
  Totals,
  Variant,
} from '@/lib/types';

/** API money is in paise; the storefront works in rupees. */
export const rupees = (paise: number | null | undefined): number => (paise ?? 0) / 100;
export const paise = (value: number): number => Math.round(value * 100);

/* ------------------------------ API shapes ------------------------------ */

export interface ApiPaged<T> {
  data: T[];
  meta: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export interface ApiProductSummary {
  id: string;
  slug: string;
  name: string;
  brand: { slug: string; name: string };
  category: { slug: string; name: string };
  subcategory: string | null;
  price: number;
  listPrice: number;
  mrp: number;
  saleEndsAt: string | null;
  ratingAvg: number;
  reviewCount: number;
  images: string[];
  badges: string[];
  tags: string[];
  colours: { name: string; hex: string }[];
  sizes: string[];
  unavailableSizes: string[];
  sizeLabel: string;
  stock: number;
  inStock: boolean;
  defaultVariantId: string | null;
  createdAt: string;
}

export interface ApiProductDetail extends ApiProductSummary {
  description: string;
  highlights: string[];
  specs: { label: string; value: string }[];
  seoTitle: string | null;
  seoDescription: string | null;
  variants: (Omit<Variant, 'price' | 'mrp' | 'listPrice'> & { price: number; mrp: number; listPrice: number })[];
  related: ApiProductSummary[];
}

export interface ApiCategory {
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  imageUrl: string | null;
  subcategories: string[];
  productCount: number;
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface ApiBrand {
  slug: string;
  name: string;
  country: string | null;
  foundedYear: number | null;
  tagline: string | null;
  description: string | null;
  imageUrl: string | null;
  featured: boolean;
  productCount: number;
}

export interface ApiReview {
  id: string;
  rating: number;
  title: string;
  body: string;
  authorName: string;
  authorLocation: string | null;
  variantLabel: string | null;
  verifiedPurchase: boolean;
  helpfulCount: number;
  reply: string | null;
  createdAt: string;
}

export interface ApiReviewPage extends ApiPaged<ApiReview> {
  summary: { average: number; count: number; distribution: { stars: number; count: number }[] };
}

export interface ApiTotals {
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

export interface ApiCart {
  id: string | null;
  guestToken: string | null;
  items: (Omit<CartLine, 'unitPrice' | 'mrp' | 'lineTotal'> & { unitPrice: number; mrp: number; lineTotal: number })[];
  couponCode: string | null;
  coupon: Cart['coupon'];
  giftWrap: boolean;
  totals: ApiTotals;
  hasIssues: boolean;
}

export interface ApiPublicConfig {
  store: { storeName: string; legalName: string; address: string; supportEmail: string; supportPhone: string };
  checkout: {
    codEnabled: boolean;
    codLimit: number;
    codFee: number;
    freeShippingThreshold: number;
    flatShippingRate: number;
    expressShippingFee: number;
    giftWrapFee: number;
    minOrderValue: number;
    maxQuantityPerItem: number;
  };
  returns: { returnWindowDays: number };
  loyalty: { pointValuePaise: number; maxRedeemBps: number; minRedeemPoints: number };
  maintenance: { enabled: boolean; message: string };
  seo: {
    siteUrl: string;
    titleTemplate: string;
    defaultTitle: string;
    defaultDescription: string;
    defaultOgImage: string;
    allowIndexing: boolean;
    organization?: { sameAs?: string[] };
  };
  referral: { enabled: boolean; refereePoints: number; referrerPoints: number };
}

/* -------------------------------- Mappers ------------------------------- */

export function toProduct(p: ApiProductSummary): Product {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    brand: p.brand.slug,
    brandName: p.brand.name,
    category: p.category.slug,
    categoryName: p.category.name,
    subcategory: p.subcategory ?? '',
    price: rupees(p.price),
    listPrice: rupees(p.listPrice),
    mrp: rupees(p.mrp),
    saleEndsAt: p.saleEndsAt,
    rating: p.ratingAvg,
    reviewCount: p.reviewCount,
    images: p.images,
    badges: p.badges,
    colours: p.colours,
    sizes: p.sizes,
    unavailableSizes: p.unavailableSizes,
    sizeLabel: p.sizeLabel,
    stock: p.stock,
    inStock: p.inStock,
    defaultVariantId: p.defaultVariantId,
    tags: p.tags,
    createdAt: p.createdAt,
  };
}

export function toProductDetail(p: ApiProductDetail): ProductDetail {
  return {
    ...toProduct(p),
    description: p.description,
    highlights: p.highlights,
    specs: p.specs,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    variants: p.variants.map((v) => ({ ...v, price: rupees(v.price), mrp: rupees(v.mrp), listPrice: rupees(v.listPrice) })),
    related: p.related.map(toProduct),
  };
}

export function toCategory(c: ApiCategory): Category {
  return {
    slug: c.slug,
    name: c.name,
    tagline: c.tagline ?? '',
    description: c.description ?? '',
    image: c.imageUrl ?? '',
    subcategories: c.subcategories ?? [],
    productCount: c.productCount ?? 0,
    seoTitle: c.seoTitle,
    seoDescription: c.seoDescription,
  };
}

export function toBrand(b: ApiBrand): Brand {
  return {
    slug: b.slug,
    name: b.name,
    origin: b.country ?? '',
    founded: b.foundedYear,
    tagline: b.tagline ?? '',
    story: b.description ?? '',
    image: b.imageUrl ?? '',
    productCount: b.productCount ?? 0,
    featured: b.featured,
  };
}

export function toReview(r: ApiReview): Review {
  return {
    id: r.id,
    author: r.authorName,
    location: r.authorLocation ?? '',
    rating: r.rating,
    title: r.title,
    body: r.body,
    date: r.createdAt,
    verified: r.verifiedPurchase,
    helpful: r.helpfulCount,
    variant: r.variantLabel,
    reply: r.reply,
  };
}

export function toReviewSummary(s: ApiReviewPage['summary']): ReviewSummary {
  return {
    average: s.average,
    count: s.count,
    distribution: [5, 4, 3, 2, 1].map((stars) => s.distribution.find((d) => d.stars === stars)?.count ?? 0),
  };
}

export function toPaged<A, B>(page: ApiPaged<A>, map: (item: A) => B): Paged<B> {
  return {
    items: page.data.map(map),
    page: page.meta.page,
    pageSize: page.meta.pageSize,
    total: page.meta.totalItems,
    totalPages: page.meta.totalPages,
  };
}

export function toTotals(t: ApiTotals): Totals {
  return {
    ...t,
    subtotal: rupees(t.subtotal),
    mrpTotal: rupees(t.mrpTotal),
    couponDiscount: rupees(t.couponDiscount),
    pointsDiscount: rupees(t.pointsDiscount),
    discountTotal: rupees(t.discountTotal),
    amountToFreeShipping: rupees(t.amountToFreeShipping),
    shipping: rupees(t.shipping),
    codFee: rupees(t.codFee),
    giftWrap: rupees(t.giftWrap),
    taxTotal: rupees(t.taxTotal),
    grandTotal: rupees(t.grandTotal),
    savings: rupees(t.savings),
  };
}

export function toCart(c: ApiCart): Cart {
  return {
    id: c.id,
    items: c.items.map((i) => ({ ...i, unitPrice: rupees(i.unitPrice), mrp: rupees(i.mrp), lineTotal: rupees(i.lineTotal) })),
    couponCode: c.couponCode,
    coupon: c.coupon,
    giftWrap: c.giftWrap,
    totals: toTotals(c.totals),
    hasIssues: c.hasIssues,
  };
}

export function toPublicConfig(c: ApiPublicConfig): PublicConfig {
  return {
    storeName: c.store.storeName,
    legalName: c.store.legalName,
    address: c.store.address,
    social: c.seo.organization?.sameAs ?? [],
    supportEmail: c.store.supportEmail,
    supportPhone: c.store.supportPhone,
    codEnabled: c.checkout.codEnabled,
    codLimit: rupees(c.checkout.codLimit),
    codFee: rupees(c.checkout.codFee),
    freeShippingThreshold: rupees(c.checkout.freeShippingThreshold),
    flatShippingRate: rupees(c.checkout.flatShippingRate),
    expressShippingFee: rupees(c.checkout.expressShippingFee),
    giftWrapFee: rupees(c.checkout.giftWrapFee),
    minOrderValue: rupees(c.checkout.minOrderValue),
    maxQuantityPerItem: c.checkout.maxQuantityPerItem,
    returnWindowDays: c.returns.returnWindowDays,
    pointValue: rupees(c.loyalty.pointValuePaise),
    maxRedeemBps: c.loyalty.maxRedeemBps,
    minRedeemPoints: c.loyalty.minRedeemPoints,
    maintenance: c.maintenance,
    siteUrl: c.seo.siteUrl,
    seo: {
      titleTemplate: c.seo.titleTemplate,
      defaultTitle: c.seo.defaultTitle,
      defaultDescription: c.seo.defaultDescription,
      defaultOgImage: c.seo.defaultOgImage,
      allowIndexing: c.seo.allowIndexing,
    },
    referral: c.referral,
  };
}
