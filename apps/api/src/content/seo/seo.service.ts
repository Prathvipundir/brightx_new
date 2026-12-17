import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@brightxstain/database';
import { paginate, skipTake } from '../../common/dto/pagination.dto.js';
import { parseSort, searchAny } from '../../common/utils/query.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { StockService } from '../../inventory/stock.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ImageQueryDto, RedirectDto, SeoEntryDto, SeoQueryDto } from './seo.dto.js';
import {
  absoluteUrl,
  breadcrumbJsonLd,
  normalisePath,
  organizationJsonLd,
  productJsonLd,
  robotsTxt,
  sitemapXml,
  websiteJsonLd,
} from './structured-data.js';

/** Paths the storefront must never redirect away (would lock customers out). */
const PROTECTED_PATHS = ['/', '/checkout', '/cart', '/login', '/account'];

export interface ResolvedMeta {
  path: string;
  title: string;
  description: string;
  canonical: string;
  robots: string;
  ogImage: string | null;
  keywords: string[];
}

@Injectable()
export class SeoService {
  private redirectCache: { at: number; map: Map<string, { toPath: string; statusCode: number }> } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly stock: StockService,
  ) {}

  /* --------------------------- Meta resolution -------------------------- */

  /**
   * Metadata for any storefront path: an explicit SEO entry wins, then the
   * entity's own SEO fields (product/category/brand/page), then defaults.
   * Canonical URLs are absolute and drop query strings.
   */
  async resolve(rawPath: string): Promise<ResolvedMeta> {
    const path = normalisePath(rawPath);
    const seo = await this.settings.get('seo');
    const entry = await this.prisma.seoEntry.findUnique({ where: { path } });
    const entity = await this.entityMeta(path);
    const title = entry?.metaTitle || entity?.title || seo.defaultTitle;
    return {
      path,
      title,
      description: entry?.metaDescription || entity?.description || seo.defaultDescription,
      canonical: absoluteUrl(seo.siteUrl, entry?.canonical || path),
      robots: !seo.allowIndexing ? 'noindex,nofollow' : (entry?.robots ?? entity?.robots ?? 'index,follow'),
      ogImage: entry?.ogImage || entity?.image || seo.defaultOgImage || null,
      keywords: entry?.keywords ?? [],
    };
  }

  private async entityMeta(path: string): Promise<{ title: string; description: string; image?: string | null; robots?: string } | null> {
    const [, section, slug] = path.split('/');
    if (!slug) return null;
    if (section === 'products') {
      const product = await this.prisma.product.findUnique({
        where: { slug },
        include: { brand: { select: { name: true } }, images: { orderBy: { position: 'asc' }, take: 1 } },
      });
      if (!product) return null;
      return {
        title: product.seoTitle || `${product.brand.name} ${product.name}`,
        description: product.seoDescription || summarise(product.description),
        image: product.images[0]?.url,
        robots: product.status === 'ACTIVE' ? 'index,follow' : 'noindex,follow',
      };
    }
    if (section === 'category') {
      const category = await this.prisma.category.findUnique({ where: { slug } });
      return category ? { title: category.seoTitle || category.name, description: category.seoDescription || summarise(category.description || category.tagline), image: category.imageUrl } : null;
    }
    if (section === 'brands') {
      const brand = await this.prisma.brand.findUnique({ where: { slug } });
      return brand ? { title: brand.name, description: summarise(brand.description || brand.tagline), image: brand.imageUrl } : null;
    }
    if (section === 'pages' || section === 'blog') {
      const page = await this.prisma.cmsPage.findUnique({ where: { slug } });
      return page ? { title: page.seoTitle || page.title, description: page.seoDescription || page.excerpt } : null;
    }
    return null;
  }

  /* --------------------------- Structured data -------------------------- */

  async organization() {
    const [seo, store] = await Promise.all([this.settings.get('seo'), this.settings.get('store')]);
    return [
      organizationJsonLd({
        siteUrl: seo.siteUrl,
        name: seo.organization.name || store.storeName,
        logo: seo.organization.logo,
        sameAs: seo.organization.sameAs,
        supportEmail: store.supportEmail,
        supportPhone: store.supportPhone,
      }),
      websiteJsonLd(seo.siteUrl, store.storeName),
    ];
  }

  async product(slug: string) {
    const product = await this.prisma.product.findUnique({
      where: { slug },
      include: {
        brand: { select: { name: true, slug: true } },
        category: { include: { parent: { select: { name: true, slug: true } } } },
        images: { orderBy: { position: 'asc' } },
        variants: { where: { status: 'ACTIVE' } },
      },
    });
    if (!product || product.status !== 'ACTIVE') throw new NotFoundException('Product not found');
    const [seo, store, available] = await Promise.all([
      this.settings.get('seo'),
      this.settings.get('store'),
      this.stock.availability(product.variants.map((v) => v.id)),
    ]);
    const crumbs = [
      { name: 'Home', path: '/' },
      ...(product.category.parent ? [{ name: product.category.parent.name, path: `/category/${product.category.parent.slug}` }] : []),
      { name: product.category.name, path: `/category/${product.category.slug}` },
      { name: product.name, path: `/products/${product.slug}` },
    ];
    return {
      product: productJsonLd({
        siteUrl: seo.siteUrl,
        slug: product.slug,
        name: product.name,
        description: product.description,
        brand: product.brand.name,
        sku: product.sku,
        images: product.images.map((i) => i.url),
        ratingAvg: product.ratingAvg,
        reviewCount: product.reviewCount,
        variants: product.variants.map((v) => ({ sku: v.sku, price: v.price, available: (available.get(v.id) ?? 0) > 0, colour: v.colour, size: v.size })),
        sellerName: store.legalName || store.storeName,
      }),
      breadcrumb: breadcrumbJsonLd(seo.siteUrl, crumbs),
    };
  }

  async categoryBreadcrumb(slug: string) {
    const category = await this.prisma.category.findUnique({ where: { slug }, include: { parent: true } });
    if (!category) throw new NotFoundException('Category not found');
    const seo = await this.settings.get('seo');
    return breadcrumbJsonLd(seo.siteUrl, [
      { name: 'Home', path: '/' },
      ...(category.parent ? [{ name: category.parent.name, path: `/category/${category.parent.slug}` }] : []),
      { name: category.name, path: `/category/${category.slug}` },
    ]);
  }

  /* ---------------------------- Sitemap/robots --------------------------- */

  async sitemapEntries() {
    const seo = await this.settings.get('seo');
    if (!seo.allowIndexing) return [];
    const [products, categories, brands, pages, entries] = await Promise.all([
      this.prisma.product.findMany({ where: { status: 'ACTIVE' }, select: { slug: true, updatedAt: true } }),
      this.prisma.category.findMany({ where: { status: 'ACTIVE' }, select: { slug: true, updatedAt: true } }),
      this.prisma.brand.findMany({ where: { status: 'ACTIVE' }, select: { slug: true, updatedAt: true } }),
      this.prisma.cmsPage.findMany({ where: { status: 'PUBLISHED', type: { not: 'HOME' } }, select: { slug: true, type: true, updatedAt: true } }),
      this.prisma.seoEntry.findMany({ select: { path: true, includeInSitemap: true, robots: true, updatedAt: true } }),
    ]);
    const excluded = new Set(entries.filter((e) => !e.includeInSitemap || e.robots.includes('noindex')).map((e) => e.path));
    const all = [
      { path: '/', lastmod: undefined as Date | undefined, changefreq: 'daily', priority: 1 },
      { path: '/products', lastmod: undefined, changefreq: 'daily', priority: 0.8 },
      { path: '/brands', lastmod: undefined, changefreq: 'weekly', priority: 0.6 },
      ...categories.map((c) => ({ path: `/category/${c.slug}`, lastmod: c.updatedAt, changefreq: 'daily', priority: 0.8 })),
      ...brands.map((b) => ({ path: `/brands/${b.slug}`, lastmod: b.updatedAt, changefreq: 'weekly', priority: 0.6 })),
      ...products.map((p) => ({ path: `/products/${p.slug}`, lastmod: p.updatedAt, changefreq: 'weekly', priority: 0.7 })),
      ...pages.map((p) => ({ path: `/${p.type === 'BLOG' ? 'blog' : 'pages'}/${p.slug}`, lastmod: p.updatedAt, changefreq: 'monthly', priority: 0.4 })),
      ...entries.filter((e) => e.includeInSitemap).map((e) => ({ path: e.path, lastmod: e.updatedAt, changefreq: 'monthly', priority: 0.5 })),
    ];
    const seen = new Set<string>();
    return all
      .filter((e) => !excluded.has(e.path) && !seo.robotsDisallow.some((d) => e.path.startsWith(d)))
      .filter((e) => (seen.has(e.path) ? false : (seen.add(e.path), true)))
      .map((e) => ({ loc: absoluteUrl(seo.siteUrl, e.path), lastmod: e.lastmod, changefreq: e.changefreq, priority: e.priority }));
  }

  async sitemap(): Promise<string> {
    return sitemapXml(await this.sitemapEntries());
  }

  async robots(): Promise<string> {
    const seo = await this.settings.get('seo');
    return robotsTxt({ siteUrl: seo.siteUrl, allowIndexing: seo.allowIndexing, disallow: seo.robotsDisallow });
  }

  /* ------------------------------ SEO entries ---------------------------- */

  async listEntries(query: SeoQueryDto) {
    const where: Prisma.SeoEntryWhereInput = { entityType: query.entityType, ...searchAny(query.q, ['path', 'name', 'metaTitle']) };
    const [rows, total] = await Promise.all([
      this.prisma.seoEntry.findMany({ where, orderBy: parseSort(query.sort, ['path', 'name', 'updatedAt'], 'path'), ...skipTake(query) }),
      this.prisma.seoEntry.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  createEntry(dto: SeoEntryDto) {
    return this.prisma.seoEntry.create({ data: { ...dto, path: normalisePath(dto.path) } });
  }

  async updateEntry(id: string, dto: Partial<SeoEntryDto>) {
    return this.prisma.seoEntry.update({ where: { id }, data: { ...dto, path: dto.path ? normalisePath(dto.path) : undefined } });
  }

  async removeEntry(id: string) {
    await this.prisma.seoEntry.delete({ where: { id } });
  }

  /** Content quality checks for the SEO dashboard. */
  async audit() {
    const [missingProductMeta, missingCategoryMeta, imagesMissingAlt, duplicateTitles, longTitles, redirectCount] = await Promise.all([
      this.prisma.product.count({ where: { status: 'ACTIVE', OR: [{ seoDescription: null }, { seoDescription: '' }] } }),
      this.prisma.category.count({ where: { status: 'ACTIVE', OR: [{ seoDescription: null }, { seoDescription: '' }] } }),
      this.prisma.productImage.count({ where: { alt: '', product: { status: 'ACTIVE' } } }),
      this.prisma.$queryRaw<{ title: string; count: number }[]>`
        SELECT COALESCE(NULLIF(seo_title, ''), name) AS title, COUNT(*)::int AS count
        FROM products WHERE status = 'ACTIVE'
        GROUP BY 1 HAVING COUNT(*) > 1 ORDER BY 2 DESC LIMIT 20`,
      this.prisma.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM seo_entries WHERE char_length(meta_title) > 60`,
      this.prisma.redirect.count({ where: { status: 'ACTIVE' } }),
    ]);
    const seo = await this.settings.get('seo');
    return {
      indexingEnabled: seo.allowIndexing,
      siteUrl: seo.siteUrl,
      productsMissingMetaDescription: missingProductMeta,
      categoriesMissingMetaDescription: missingCategoryMeta,
      imagesMissingAlt,
      duplicateProductTitles: duplicateTitles,
      entriesWithLongTitles: longTitles[0]?.count ?? 0,
      activeRedirects: redirectCount,
    };
  }

  /* ------------------------------- Redirects ----------------------------- */

  async listRedirects(query: SeoQueryDto) {
    const where: Prisma.RedirectWhereInput = searchAny(query.q, ['fromPath', 'toPath', 'note']) ?? {};
    const [rows, total] = await Promise.all([
      this.prisma.redirect.findMany({ where, orderBy: parseSort(query.sort, ['fromPath', 'hits', 'createdAt']), ...skipTake(query) }),
      this.prisma.redirect.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async createRedirect(dto: RedirectDto) {
    const data = await this.validateRedirect(dto);
    const created = await this.prisma.redirect.create({ data });
    this.redirectCache = null;
    return created;
  }

  async updateRedirect(id: string, dto: Partial<RedirectDto>) {
    const current = await this.prisma.redirect.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Redirect not found');
    const data = await this.validateRedirect({ ...current, ...dto, note: dto.note ?? current.note }, id);
    const updated = await this.prisma.redirect.update({ where: { id }, data });
    this.redirectCache = null;
    return updated;
  }

  async removeRedirect(id: string) {
    await this.prisma.redirect.delete({ where: { id } });
    this.redirectCache = null;
  }

  /** Lookup used by the storefront middleware. Counts hits. Cached for 30s. */
  async matchRedirect(rawPath: string) {
    const path = normalisePath(rawPath);
    const map = await this.redirectMap();
    const hit = map.get(path);
    if (!hit) return null;
    void this.prisma.redirect.update({ where: { fromPath: path }, data: { hits: { increment: 1 } } }).catch(() => undefined);
    return { fromPath: path, ...hit };
  }

  /** All active redirects (the storefront caches this list at the edge). */
  async activeRedirects() {
    return [...(await this.redirectMap()).entries()].map(([fromPath, r]) => ({ fromPath, ...r }));
  }

  private async redirectMap() {
    if (this.redirectCache && Date.now() - this.redirectCache.at < 30_000) return this.redirectCache.map;
    const rows = await this.prisma.redirect.findMany({ where: { status: 'ACTIVE' }, select: { fromPath: true, toPath: true, statusCode: true } });
    const map = new Map(rows.map((r) => [r.fromPath, { toPath: r.toPath, statusCode: r.statusCode }]));
    this.redirectCache = { at: Date.now(), map };
    return map;
  }

  /** Rejects protected sources, self-redirects and loops/chains. */
  private async validateRedirect(dto: RedirectDto, id?: string) {
    const fromPath = normalisePath(dto.fromPath);
    const toPath = /^https?:\/\//.test(dto.toPath) ? dto.toPath : normalisePath(dto.toPath);
    if (PROTECTED_PATHS.includes(fromPath)) throw new BadRequestException(`${fromPath} cannot be redirected`);
    if (fromPath === toPath) throw new BadRequestException('A path cannot redirect to itself');
    const others = await this.prisma.redirect.findMany({ where: { status: 'ACTIVE', id: id ? { not: id } : undefined }, select: { fromPath: true, toPath: true } });
    const next = new Map(others.map((r) => [r.fromPath, r.toPath]));
    next.set(fromPath, toPath);
    let cursor: string | undefined = toPath;
    for (let hops = 0; cursor && hops < 20; hops += 1) {
      if (cursor === fromPath) throw new ConflictException('This redirect would create a loop');
      cursor = next.get(cursor);
    }
    if (next.has(toPath)) throw new ConflictException(`${toPath} already redirects to ${next.get(toPath)}. Point to the final URL instead.`);
    return { fromPath, toPath, statusCode: dto.statusCode ?? 301, status: dto.status ?? 'ACTIVE', note: dto.note ?? '' };
  }

  /* ------------------------------ Image ALT ------------------------------ */

  async images(query: ImageQueryDto) {
    const where: Prisma.ProductImageWhereInput = {
      alt: query.missingAlt ? '' : undefined,
      product: { ...searchAny(query.q, ['name', 'sku']) },
    };
    const [rows, total] = await Promise.all([
      this.prisma.productImage.findMany({
        where,
        include: { product: { select: { id: true, name: true, slug: true, sku: true, brand: { select: { name: true } } } } },
        orderBy: [{ product: { name: 'asc' } }, { position: 'asc' }, { id: 'asc' }],
        ...skipTake(query),
      }),
      this.prisma.productImage.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  updateImageAlt(id: string, alt: string) {
    return this.prisma.productImage.update({ where: { id }, data: { alt: alt.trim() } });
  }

  /** Fills empty ALT text with "Brand Product – view N". Never overwrites what staff wrote. */
  async fillMissingAlt(): Promise<{ updated: number }> {
    const updated = await this.prisma.$executeRaw`
      UPDATE product_images i
      SET alt = LEFT(b.name || ' ' || p.name || CASE WHEN i.position > 0 THEN ' - view ' || (i.position + 1) ELSE '' END, 200)
      FROM products p JOIN brands b ON b.id = p.brand_id
      WHERE p.id = i.product_id AND i.alt = ''`;
    return { updated };
  }
}

function summarise(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}
