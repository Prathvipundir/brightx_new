import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@brightxstain/database';
import { paginate } from '../../common/dto/pagination.dto.js';
import { StockService } from '../../inventory/stock.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import type { StorefrontProductQueryDto, StorefrontSort } from './storefront.dto.js';

const SUMMARY_INCLUDE = {
  brand: { select: { slug: true, name: true } },
  category: { select: { slug: true, name: true } },
  images: { orderBy: { position: 'asc' }, select: { url: true, alt: true } },
  variants: {
    where: { status: 'ACTIVE' },
    orderBy: { position: 'asc' },
    select: { id: true, sku: true, title: true, colour: true, colourHex: true, size: true, price: true, mrp: true },
  },
} satisfies Prisma.ProductInclude;

type ProductWithVariants = Prisma.ProductGetPayload<{ include: typeof SUMMARY_INCLUDE }>;

const ORDER: Record<StorefrontSort, Prisma.ProductOrderByWithRelationInput[]> = {
  featured: [{ featured: 'desc' }, { reviewCount: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
  newest: [{ createdAt: 'desc' }, { id: 'asc' }],
  'price-asc': [{ priceMin: 'asc' }, { id: 'asc' }],
  'price-desc': [{ priceMin: 'desc' }, { id: 'asc' }],
  rating: [{ ratingAvg: 'desc' }, { reviewCount: 'desc' }, { id: 'asc' }],
  popular: [{ reviewCount: 'desc' }, { id: 'asc' }],
  name: [{ name: 'asc' }, { id: 'asc' }],
};

/** Read-only catalogue for the storefront: only ACTIVE products and variants. */
@Injectable()
export class StorefrontService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly stock: StockService,
  ) {}

  async listProducts(query: StorefrontProductQueryDto) {
    const where = await this.buildWhere(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: SUMMARY_INCLUDE,
        orderBy: ORDER[query.sort],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.product.count({ where }),
    ]);
    return paginate(await this.summaries(rows), total, query);
  }

  async getProduct(slug: string) {
    const product = await this.prisma.product.findFirst({
      where: { slug, status: 'ACTIVE' },
      include: SUMMARY_INCLUDE,
    });
    if (!product) throw new NotFoundException('Product not found');
    const [summary] = await this.summaries([product]);
    const [prices, available] = await Promise.all([
      this.pricing.effectivePrices(product.variants),
      this.stock.availability(product.variants.map((v) => v.id)),
    ]);
    const related = await this.prisma.product.findMany({
      where: { status: 'ACTIVE', id: { not: product.id }, OR: [{ categoryId: product.categoryId }, { brandId: product.brandId }] },
      include: SUMMARY_INCLUDE,
      orderBy: [{ reviewCount: 'desc' }, { id: 'asc' }],
      take: 8,
    });
    return {
      ...summary!,
      description: product.description,
      highlights: product.highlights,
      specs: product.specs,
      seoTitle: product.seoTitle,
      seoDescription: product.seoDescription,
      variants: product.variants.map((variant) => {
        const price = prices.get(variant.id)!;
        return {
          ...variant,
          price: price.price,
          listPrice: price.listPrice,
          saleEndsAt: price.saleEndsAt,
          available: Math.max(0, available.get(variant.id) ?? 0),
        };
      }),
      related: await this.summaries(related),
    };
  }

  /** Brand, colour, size and price facets for the current category/search (other filters ignored). */
  async facets(query: Pick<StorefrontProductQueryDto, 'category' | 'q' | 'tag'>) {
    const where = await this.buildWhere({ category: query.category, q: query.q, tag: query.tag } as StorefrontProductQueryDto);
    const products = await this.prisma.product.findMany({
      where,
      take: 5000,
      select: {
        priceMin: true,
        subcategory: true,
        brand: { select: { slug: true, name: true } },
        variants: { where: { status: 'ACTIVE' }, select: { colour: true, colourHex: true, size: true, position: true } },
      },
    });
    const brands = new Map<string, { slug: string; name: string; count: number }>();
    const colours = new Map<string, { name: string; hex: string | null; count: number }>();
    const sizes = new Map<string, number>();
    const subcategories = new Map<string, number>();
    let min = Number.POSITIVE_INFINITY;
    let max = 0;
    for (const product of products) {
      const brand = brands.get(product.brand.slug) ?? { ...product.brand, count: 0 };
      brand.count += 1;
      brands.set(product.brand.slug, brand);
      if (product.subcategory) subcategories.set(product.subcategory, (subcategories.get(product.subcategory) ?? 0) + 1);
      min = Math.min(min, product.priceMin);
      max = Math.max(max, product.priceMin);
      for (const colourName of new Set(product.variants.map((v) => v.colour).filter(Boolean) as string[])) {
        const hex = product.variants.find((v) => v.colour === colourName)?.colourHex ?? null;
        const colour = colours.get(colourName) ?? { name: colourName, hex, count: 0 };
        colour.count += 1;
        colours.set(colourName, colour);
      }
      for (const size of new Set(product.variants.map((v) => v.size).filter(Boolean) as string[])) {
        sizes.set(size, (sizes.get(size) ?? 0) + 1);
      }
    }
    return {
      total: products.length,
      brands: [...brands.values()].sort((a, b) => a.name.localeCompare(b.name)),
      colours: [...colours.values()].sort((a, b) => b.count - a.count),
      sizes: [...sizes.entries()].map(([value, count]) => ({ value, count })),
      subcategories: [...subcategories.entries()].map(([value, count]) => ({ value, count })),
      price: { min: products.length ? min : 0, max },
    };
  }

  async suggest(q: string) {
    const term = q.trim();
    if (term.length < 2) return { products: [], categories: [], brands: [] };
    const contains = { contains: term, mode: 'insensitive' as const };
    const [products, categories, brands] = await Promise.all([
      this.prisma.product.findMany({
        where: { status: 'ACTIVE', OR: [{ name: contains }, { brand: { name: contains } }, { subcategory: contains }] },
        include: SUMMARY_INCLUDE,
        orderBy: [{ reviewCount: 'desc' }, { id: 'asc' }],
        take: 6,
      }),
      this.prisma.category.findMany({ where: { status: 'ACTIVE', name: contains }, select: { slug: true, name: true }, take: 4 }),
      this.prisma.brand.findMany({ where: { status: 'ACTIVE', name: contains }, select: { slug: true, name: true }, take: 4 }),
    ]);
    return { products: await this.summaries(products), categories, brands };
  }

  async categories() {
    const categories = await this.prisma.category.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true, slug: true, name: true, tagline: true, description: true, imageUrl: true, parentId: true,
        showInMenu: true, seoTitle: true, seoDescription: true,
        _count: { select: { products: { where: { status: 'ACTIVE' } } } },
      },
    });
    const subcategories = await this.prisma.product.groupBy({
      by: ['categoryId', 'subcategory'],
      where: { status: 'ACTIVE', subcategory: { not: null } },
      _count: true,
    });
    return categories.map(({ _count, ...category }) => ({
      ...category,
      productCount: _count.products,
      subcategories: subcategories.filter((s) => s.categoryId === category.id).map((s) => s.subcategory!).sort(),
    }));
  }

  async category(slug: string) {
    const category = (await this.categories()).find((item) => item.slug === slug);
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async brands() {
    const brands = await this.prisma.brand.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: {
        id: true, slug: true, name: true, country: true, foundedYear: true, tagline: true, description: true,
        imageUrl: true, featured: true,
        _count: { select: { products: { where: { status: 'ACTIVE' } } } },
      },
    });
    return brands.map(({ _count, ...brand }) => ({ ...brand, productCount: _count.products }));
  }

  async brand(slug: string) {
    const brand = (await this.brands()).find((item) => item.slug === slug);
    if (!brand) throw new NotFoundException('Brand not found');
    return brand;
  }

  /** Storefront product cards: effective price, colours, sizes and stock across variants. */
  async summaries(products: ProductWithVariants[]) {
    const variants = products.flatMap((product) => product.variants);
    const [prices, available] = await Promise.all([
      this.pricing.effectivePrices(variants),
      this.stock.availability(variants.map((v) => v.id)),
    ]);
    return products.map((product) => {
      const priced = product.variants.map((variant) => ({
        ...variant,
        effective: prices.get(variant.id)!,
        available: Math.max(0, available.get(variant.id) ?? 0),
      }));
      const cheapest = [...priced].sort((a, b) => a.effective.price - b.effective.price)[0];
      const colours = new Map<string, string | null>();
      for (const v of priced) if (v.colour && !colours.has(v.colour)) colours.set(v.colour, v.colourHex);
      const sizes = [...new Set(priced.map((v) => v.size).filter(Boolean) as string[])];
      const stock = priced.reduce((sum, v) => sum + v.available, 0);
      return {
        id: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        category: product.category,
        subcategory: product.subcategory,
        price: cheapest?.effective.price ?? 0,
        listPrice: cheapest?.effective.listPrice ?? 0,
        mrp: cheapest?.mrp ?? 0,
        saleEndsAt: cheapest?.effective.saleEndsAt ?? null,
        ratingAvg: product.ratingAvg,
        reviewCount: product.reviewCount,
        images: product.images.map((image) => image.url),
        badges: product.badges,
        tags: product.tags,
        colours: [...colours.entries()].map(([name, hex]) => ({ name, hex })),
        sizes,
        unavailableSizes: sizes.filter((size) => priced.filter((v) => v.size === size).every((v) => v.available === 0)),
        sizeLabel: product.sizeLabel,
        stock,
        inStock: stock > 0,
        defaultVariantId: (priced.find((v) => v.available > 0) ?? priced[0])?.id ?? null,
        createdAt: product.createdAt,
      };
    });
  }

  private async buildWhere(query: StorefrontProductQueryDto): Promise<Prisma.ProductWhereInput> {
    const and: Prisma.ProductWhereInput[] = [{ status: 'ACTIVE' }];
    if (query.ids?.length) and.push({ id: { in: query.ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)) } });
    if (query.category) {
      const category = await this.prisma.category.findUnique({
        where: { slug: query.category },
        select: { id: true, children: { select: { id: true } } },
      });
      and.push({ categoryId: { in: category ? [category.id, ...category.children.map((c) => c.id)] : [] } });
    }
    if (query.subcategory) and.push({ subcategory: { equals: query.subcategory, mode: 'insensitive' } });
    if (query.brand?.length) and.push({ brand: { slug: { in: query.brand } } });
    if (query.tag) and.push({ tags: { has: query.tag } });
    if (query.minPrice !== undefined) and.push({ priceMin: { gte: query.minPrice } });
    if (query.maxPrice !== undefined) and.push({ priceMin: { lte: query.maxPrice } });
    if (query.colour?.length) and.push({ variants: { some: { status: 'ACTIVE', colour: { in: query.colour, mode: 'insensitive' } } } });
    if (query.size?.length) and.push({ variants: { some: { status: 'ACTIVE', size: { in: query.size, mode: 'insensitive' } } } });
    if (query.onSale) {
      and.push({ variants: { some: { status: 'ACTIVE', price: { lt: this.prisma.productVariant.fields.mrp } } } });
    }
    const term = query.q?.trim();
    if (term) {
      const words = term.split(/\s+/).slice(0, 5);
      for (const word of words) {
        const contains = { contains: word, mode: 'insensitive' as const };
        and.push({
          OR: [
            { name: contains },
            { brand: { name: contains } },
            { category: { name: contains } },
            { subcategory: contains },
            { tags: { has: word.toLowerCase() } },
            { variants: { some: { colour: contains } } },
          ],
        });
      }
    }
    if (query.inStock) {
      const rows = await this.prisma.$queryRaw<{ product_id: string }[]>`
        SELECT v.product_id FROM product_variants v
        JOIN inventory_items i ON i.variant_id = v.id
        JOIN warehouses w ON w.id = i.warehouse_id AND w.status = 'ACTIVE' AND w.type <> 'RETURNS'
        WHERE v.status = 'ACTIVE'
        GROUP BY v.product_id HAVING SUM(i.on_hand - i.reserved) > 0`;
      and.push({ id: { in: rows.map((row) => row.product_id) } });
    }
    return { AND: and };
  }
}
