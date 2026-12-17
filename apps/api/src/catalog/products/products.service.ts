import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@brightxstain/database';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { paginate, skipTake } from '../../common/dto/pagination.dto.js';
import { parseSort } from '../../common/utils/query.js';
import { uniqueSlug } from '../../common/utils/slug.js';
import { StockService } from '../../inventory/stock.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import type {
  CreateProductDto,
  CreateVariantDto,
  ProductQueryDto,
  UpdateProductDto,
  UpdateVariantDto,
} from './products.dto.js';

const variantTitle = (v: { title?: string; colour?: string | null; size?: string | null }) =>
  v.title ?? ([v.colour, v.size].filter(Boolean).join(' / ') || 'Default');

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly stock: StockService,
  ) {}

  async list(query: ProductQueryDto) {
    const term = query.q?.trim();
    const where: Prisma.ProductWhereInput = {
      status: query.status,
      categoryId: query.categoryId,
      brandId: query.brandId,
      featured: query.featured,
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { sku: { contains: term, mode: 'insensitive' } },
              { variants: { some: { sku: { contains: term, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: {
          brand: { select: { id: true, name: true, slug: true } },
          category: { select: { id: true, name: true, slug: true } },
          gstRate: { select: { id: true, name: true, rateBps: true } },
          images: { orderBy: { position: 'asc' }, take: 1 },
          variants: {
            orderBy: { position: 'asc' },
            select: { id: true, sku: true, title: true, colour: true, size: true, price: true, mrp: true, cost: true, status: true },
          },
          _count: { select: { variants: true } },
        },
        orderBy: parseSort(query.sort, ['name', 'createdAt', 'updatedAt', 'priceMin', 'ratingAvg', 'reviewCount']),
        ...skipTake(query),
      }),
      this.prisma.product.count({ where }),
    ]);
    const stock = await this.stockByProduct(rows.map((row) => row.id));
    const data = rows.map(({ _count, ...row }) => ({
      ...row,
      variantCount: _count.variants,
      stock: stock.get(row.id) ?? { onHand: 0, available: 0 },
    }));
    return paginate(data, total, query);
  }

  async get(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        brand: true,
        category: true,
        gstRate: true,
        images: { orderBy: { position: 'asc' } },
        attributeValues: { include: { attribute: true } },
        variants: {
          orderBy: { position: 'asc' },
          include: { inventory: { include: { warehouse: { select: { id: true, code: true, name: true } } } } },
        },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    return {
      ...product,
      variants: product.variants.map((variant) => ({
        ...variant,
        onHand: variant.inventory.reduce((sum, row) => sum + row.onHand, 0),
        available: variant.inventory.reduce((sum, row) => sum + row.onHand - row.reserved, 0),
      })),
    };
  }

  async create(dto: CreateProductDto, actor: AuthUser) {
    const { variants, images, attributes, specs, ...fields } = dto;
    this.assertVariantPrices(variants);
    const slug = dto.slug ?? (await uniqueSlug(dto.name, (s) => this.slugTaken(s)));
    const id = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          ...fields,
          slug,
          specs: (specs ?? []) as unknown as Prisma.InputJsonValue,
          publishedAt: dto.status === 'ACTIVE' ? new Date() : null,
          images: images ? { create: images.map((image, position) => ({ ...image, position })) } : undefined,
          attributeValues: attributes ? { create: attributes } : undefined,
          variants: {
            create: variants.map((variant, position) => ({
              ...variant,
              title: variantTitle(variant),
              position: variant.position ?? position,
            })),
          },
        },
      });
      await this.pricing.refreshPriceRange(tx, product.id);
      return product.id;
    });
    void actor;
    return this.get(id);
  }

  async update(id: string, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id }, include: { _count: { select: { variants: { where: { status: 'ACTIVE' } } } } } });
    if (!existing) throw new NotFoundException('Product not found');
    if (dto.status === 'ACTIVE' && existing._count.variants === 0) {
      throw new BadRequestException('Add at least one active variant before publishing');
    }
    const { images, attributes, specs, ...fields } = dto;
    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          ...fields,
          specs: specs ? (specs as unknown as Prisma.InputJsonValue) : undefined,
          publishedAt: dto.status === 'ACTIVE' && !existing.publishedAt ? new Date() : undefined,
        },
      });
      if (images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({
          data: images.map((image, position) => ({ ...image, productId: id, position })),
        });
      }
      if (attributes) {
        await tx.productAttributeValue.deleteMany({ where: { productId: id } });
        await tx.productAttributeValue.createMany({
          data: attributes.map((value) => ({ ...value, productId: id })),
        });
      }
    });
    return this.get(id);
  }

  /** Products with sales history cannot be deleted; archive them instead. */
  async remove(id: string): Promise<void> {
    const sold = await this.prisma.orderItem.count({ where: { productId: id } });
    if (sold) {
      throw new ConflictException('This product has orders. Set its status to ARCHIVED instead.');
    }
    await this.prisma.$transaction(async (tx) => {
      const variants = await tx.productVariant.findMany({ where: { productId: id }, select: { id: true } });
      const ids = variants.map((v) => v.id);
      const stock = await tx.inventoryItem.aggregate({ where: { variantId: { in: ids } }, _sum: { onHand: true } });
      if ((stock._sum.onHand ?? 0) > 0) {
        throw new ConflictException('This product still has stock. Archive it or adjust stock to zero first.');
      }
      await tx.inventoryItem.deleteMany({ where: { variantId: { in: ids } } });
      await tx.product.delete({ where: { id } });
    });
  }

  /* ------------------------------- Variants ----------------------------- */

  async addVariant(productId: string, dto: CreateVariantDto) {
    this.assertVariantPrices([dto]);
    await this.ensureProduct(productId);
    return this.prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.create({
        data: { ...dto, productId, title: variantTitle(dto) },
      });
      await this.pricing.refreshPriceRange(tx, productId);
      return variant;
    });
  }

  async updateVariant(productId: string, variantId: string, dto: UpdateVariantDto, actor: AuthUser) {
    const variant = await this.prisma.productVariant.findFirst({ where: { id: variantId, productId } });
    if (!variant) throw new NotFoundException('Variant not found');
    const { price, mrp, priceChangeReason, ...fields } = dto;
    return this.prisma.$transaction(async (tx) => {
      if (price !== undefined || mrp !== undefined) {
        await this.pricing.setPrice(
          tx,
          variant,
          { price: price ?? variant.price, mrp: mrp ?? variant.mrp },
          priceChangeReason ?? 'Manual edit',
          actor,
        );
      }
      const updated = await tx.productVariant.update({
        where: { id: variantId },
        data: {
          ...fields,
          title: fields.title ?? (fields.colour !== undefined || fields.size !== undefined
            ? variantTitle({ colour: fields.colour ?? variant.colour, size: fields.size ?? variant.size })
            : undefined),
        },
      });
      await this.pricing.refreshPriceRange(tx, productId);
      return updated;
    });
  }

  async removeVariant(productId: string, variantId: string): Promise<void> {
    const variant = await this.prisma.productVariant.findFirst({ where: { id: variantId, productId } });
    if (!variant) throw new NotFoundException('Variant not found');
    const sold = await this.prisma.orderItem.count({ where: { variantId } });
    if (sold) throw new ConflictException('This variant has orders. Set its status to INACTIVE instead.');
    const available = await this.stock.availability([variantId]);
    if ((available.get(variantId) ?? 0) > 0) {
      throw new ConflictException('This variant still has stock. Adjust stock to zero first.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.inventoryItem.deleteMany({ where: { variantId } });
      await tx.productVariant.delete({ where: { id: variantId } });
      await this.pricing.refreshPriceRange(tx, productId);
    });
  }

  private assertVariantPrices(variants: { sku: string; price: number; mrp: number }[]): void {
    const bad = variants.find((variant) => variant.price > variant.mrp);
    if (bad) throw new BadRequestException(`${bad.sku}: price cannot exceed MRP`);
    const skus = variants.map((variant) => variant.sku.toUpperCase());
    if (new Set(skus).size !== skus.length) throw new BadRequestException('Variant SKUs must be unique');
  }

  private async ensureProduct(id: string): Promise<void> {
    if (!(await this.prisma.product.findUnique({ where: { id }, select: { id: true } }))) {
      throw new NotFoundException('Product not found');
    }
  }

  private async slugTaken(slug: string): Promise<boolean> {
    return (await this.prisma.product.count({ where: { slug } })) > 0;
  }

  private async stockByProduct(productIds: string[]) {
    const result = new Map<string, { onHand: number; available: number }>();
    if (!productIds.length) return result;
    const rows = await this.prisma.$queryRaw<{ product_id: string; on_hand: number; available: number }[]>`
      SELECT v.product_id, COALESCE(SUM(i.on_hand), 0)::int AS on_hand,
             COALESCE(SUM(i.on_hand - i.reserved), 0)::int AS available
      FROM product_variants v
      LEFT JOIN inventory_items i ON i.variant_id = v.id
      WHERE v.product_id = ANY(${productIds}::uuid[])
      GROUP BY v.product_id`;
    for (const row of rows) result.set(row.product_id, { onHand: row.on_hand, available: row.available });
    return result;
  }
}
