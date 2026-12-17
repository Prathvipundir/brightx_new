/**
 * Server-side reads of public storefront data, cached with Next.js `use cache`.
 * Entries refresh every minute or so (cacheLife 'minutes'), and can be purged
 * on demand by tag through /api/revalidate.
 */
import { cacheLife, cacheTag } from 'next/cache';
import type { Brand, Category, Paged, Product, ProductDetail, PublicConfig, Review, ReviewSummary } from '@/lib/types';
import { ApiError, apiGet, qs } from './http';
import {
  type ApiBrand,
  type ApiCategory,
  type ApiPaged,
  type ApiProductDetail,
  type ApiProductSummary,
  type ApiPublicConfig,
  type ApiReview,
  type ApiReviewPage,
  toBrand,
  toCategory,
  toPaged,
  toProduct,
  toProductDetail,
  toPublicConfig,
  toReview,
  toReviewSummary,
} from './mappers';

async function getOrNull<T>(path: string): Promise<T | null> {
  try {
    return await apiGet<T>(path);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function getPublicConfig(): Promise<PublicConfig> {
  'use cache';
  cacheLife('minutes');
  cacheTag('config');
  return toPublicConfig(await apiGet<ApiPublicConfig>('/config/public'));
}

export async function getCategories(): Promise<Category[]> {
  'use cache';
  cacheLife('minutes');
  cacheTag('catalog');
  return (await apiGet<ApiCategory[]>('/catalog/categories')).map(toCategory);
}

export async function getCategory(slug: string): Promise<Category | null> {
  return (await getCategories()).find((category) => category.slug === slug) ?? null;
}

export async function getBrands(): Promise<Brand[]> {
  'use cache';
  cacheLife('minutes');
  cacheTag('catalog');
  return (await apiGet<ApiBrand[]>('/catalog/brands')).map(toBrand);
}

export async function getBrand(slug: string): Promise<Brand | null> {
  return (await getBrands()).find((brand) => brand.slug === slug) ?? null;
}

export interface ProductQuery {
  q?: string;
  category?: string;
  subcategory?: string;
  brand?: string[];
  tag?: string;
  onSale?: boolean;
  inStock?: boolean;
  sort?: 'featured' | 'newest' | 'price-asc' | 'price-desc' | 'rating' | 'popular' | 'name';
  page?: number;
  pageSize?: number;
}

export async function getProducts(query: ProductQuery = {}): Promise<Paged<Product>> {
  'use cache';
  cacheLife('minutes');
  cacheTag('catalog');
  const page = await apiGet<ApiPaged<ApiProductSummary>>(`/catalog/products${qs({ ...query })}`);
  return toPaged(page, toProduct);
}

/** Every product matching the query (pages of 100), for listings filtered in the browser. */
export async function getAllProducts(query: Omit<ProductQuery, 'page' | 'pageSize'> = {}): Promise<Product[]> {
  'use cache';
  cacheLife('minutes');
  cacheTag('catalog');
  const items: Product[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const result = await apiGet<ApiPaged<ApiProductSummary>>(`/catalog/products${qs({ ...query, page, pageSize: 100 })}`);
    items.push(...result.data.map(toProduct));
    if (page >= result.meta.totalPages) break;
  }
  return items;
}

export async function getProduct(slug: string): Promise<ProductDetail | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag('catalog', `product:${slug}`);
  const product = await getOrNull<ApiProductDetail>(`/catalog/products/${encodeURIComponent(slug)}`);
  return product ? toProductDetail(product) : null;
}

export async function getReviews(slug: string): Promise<{ reviews: Review[]; summary: ReviewSummary; total: number }> {
  'use cache';
  cacheLife('minutes');
  cacheTag('reviews', `product:${slug}`);
  const page = await apiGet<ApiReviewPage>(`/catalog/products/${encodeURIComponent(slug)}/reviews?pageSize=6&sort=helpful`);
  return { reviews: page.data.map(toReview), summary: toReviewSummary(page.summary), total: page.meta.totalItems };
}

export interface FeaturedReview {
  id: string;
  body: string;
  author: string;
  location: string;
  product: { name: string; slug: string };
}

export async function getFeaturedReviews(): Promise<FeaturedReview[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('reviews');
  const rows = await apiGet<(ApiReview & { product: { name: string; slug: string } })[]>('/catalog/reviews/featured');
  return rows.map((r) => ({ id: r.id, body: r.body, author: r.authorName, location: r.authorLocation ?? '', product: r.product }));
}

/* --------------------------------- Content -------------------------------- */

export interface CmsSection {
  id: string;
  type: string;
  visible?: boolean;
  settings: Record<string, unknown>;
}

export interface CmsPage {
  id: string;
  title: string;
  slug: string;
  type: string;
  excerpt: string;
  sections: CmsSection[];
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
  authorName: string;
}

export async function getHomePage(): Promise<CmsPage | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag('content');
  return getOrNull<CmsPage>('/cms/home');
}

export async function getCmsPage(slug: string): Promise<CmsPage | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag('content');
  return getOrNull<CmsPage>(`/cms/published/${encodeURIComponent(slug)}`);
}

export async function getBlocks(keys: string[]): Promise<Record<string, unknown>> {
  'use cache';
  cacheLife('minutes');
  cacheTag('content');
  return apiGet<Record<string, unknown>>(`/cms/blocks${qs({ keys })}`);
}

export interface FaqGroup {
  title: string;
  items: { q: string; a: string }[];
}

export async function getFaq(): Promise<FaqGroup[]> {
  const blocks = await getBlocks(['faq']);
  return Array.isArray(blocks['faq']) ? (blocks['faq'] as FaqGroup[]) : [];
}

export async function getAnnouncements(): Promise<string[]> {
  const blocks = await getBlocks(['announcements']);
  const list = blocks['announcements'];
  return Array.isArray(list) ? list.map((item) => (typeof item === 'string' ? item : String((item as { text?: string }).text ?? ''))).filter(Boolean) : [];
}

export async function getReturnReasons(): Promise<string[]> {
  const blocks = await getBlocks(['return-reasons']);
  const list = blocks['return-reasons'];
  return Array.isArray(list) ? list.map((item) => (typeof item === 'string' ? item : String((item as { label?: string }).label ?? ''))).filter(Boolean) : [];
}

export interface LoyaltyProgram {
  tiers: { id: string; name: string; minSpend: number; pointsPer100: number; perks: string[] }[];
  rewards: { id: string; title: string; description: string; cost: number; type: string; value: number; minOrderAmount: number }[];
}

export async function getLoyaltyProgram(): Promise<LoyaltyProgram> {
  'use cache';
  cacheLife('minutes');
  cacheTag('config');
  const program = await apiGet<LoyaltyProgram>('/loyalty/program');
  return {
    tiers: program.tiers.map((t) => ({ ...t, minSpend: t.minSpend / 100 })),
    rewards: program.rewards.map((r) => ({ ...r, value: r.value / 100, minOrderAmount: r.minOrderAmount / 100 })),
  };
}

/* ----------------------------------- SEO ---------------------------------- */

export interface SeoMeta {
  title: string;
  description: string;
  canonical: string;
  /** e.g. "index,follow" or "noindex,nofollow". */
  robots: string;
  keywords: string[];
  ogImage: string | null;
}

export async function getSeoMeta(path: string): Promise<SeoMeta | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag('seo');
  try {
    return await apiGet<SeoMeta>(`/seo/meta${qs({ path })}`);
  } catch {
    return null;
  }
}

export async function getProductStructuredData(slug: string): Promise<{ product: object; breadcrumb: object } | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag('catalog', `product:${slug}`);
  return getOrNull(`/seo/structured-data/products/${encodeURIComponent(slug)}`);
}

export async function getCategoryBreadcrumb(slug: string): Promise<object | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag('catalog');
  return getOrNull(`/seo/structured-data/categories/${encodeURIComponent(slug)}`);
}

export async function getOrganizationStructuredData(): Promise<object[] | object | null> {
  'use cache';
  cacheLife('hours');
  cacheTag('seo');
  return getOrNull('/seo/structured-data/organization');
}

export interface PublicIntegrations {
  ga4?: { measurementId?: string };
  'meta-pixel'?: { pixelId?: string };
  'search-console'?: { verificationToken?: string };
  push?: { publicKey?: string };
}

export async function getPublicIntegrations(): Promise<PublicIntegrations> {
  'use cache';
  cacheLife('minutes');
  cacheTag('config');
  try {
    return await apiGet<PublicIntegrations>('/integrations/public');
  } catch {
    return {};
  }
}
