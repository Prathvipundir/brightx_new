import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma } from '@brightxstain/database';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { BulkPriceUpdateDto, CreatePriceScheduleDto } from './pricing.dto.js';

type Tx = Prisma.TransactionClient;

export type AdjustmentMode = 'PERCENT' | 'AMOUNT' | 'SET';

/**
 * New value after an adjustment (pure, unit-tested).
 * PERCENT: value in basis points, may be negative (-1000 = 10% off).
 * AMOUNT: paise added (or removed when negative). SET: absolute paise.
 * Results are rounded to whole rupees, the way retail prices are shown.
 */
export function applyAdjustment(current: number, mode: AdjustmentMode, value: number): number {
  const next =
    mode === 'SET' ? value : mode === 'AMOUNT' ? current + value : current + (current * value) / 10_000;
  return Math.max(0, Math.round(next / 100) * 100);
}

export interface EffectivePrice {
  /** What the customer pays now. */
  price: number;
  /** List price before an active sale schedule (equals price when none). */
  listPrice: number;
  mrp: number;
  saleEndsAt: Date | null;
}

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Current price per variant, applying the cheapest active sale schedule. */
  async effectivePrices(
    variants: { id: string; price: number; mrp: number }[],
    tx: Tx = this.prisma,
    at: Date = new Date(),
  ): Promise<Map<string, EffectivePrice>> {
    const schedules = variants.length
      ? await tx.priceSchedule.findMany({
          where: { variantId: { in: variants.map((v) => v.id) }, startsAt: { lte: at }, endsAt: { gte: at } },
          orderBy: { price: 'asc' },
        })
      : [];
    const best = new Map<string, (typeof schedules)[number]>();
    for (const schedule of schedules) if (!best.has(schedule.variantId)) best.set(schedule.variantId, schedule);
    return new Map(
      variants.map((variant) => {
        const sale = best.get(variant.id);
        const onSale = sale !== undefined && sale.price < variant.price;
        return [
          variant.id,
          {
            price: onSale ? sale.price : variant.price,
            listPrice: variant.price,
            mrp: variant.mrp,
            saleEndsAt: onSale ? sale.endsAt : null,
          },
        ];
      }),
    );
  }

  /** Recomputes a product's denormalised price range from its active variants. */
  async refreshPriceRange(tx: Tx, productId: string): Promise<void> {
    const range = await tx.productVariant.aggregate({
      where: { productId, status: 'ACTIVE' },
      _min: { price: true },
      _max: { price: true },
    });
    await tx.product.update({
      where: { id: productId },
      data: { priceMin: range._min.price ?? 0, priceMax: range._max.price ?? 0 },
    });
  }

  /** Changes a variant's price/MRP and writes the history row, in the caller's transaction. */
  async setPrice(
    tx: Tx,
    variant: { id: string; price: number; mrp: number },
    next: { price: number; mrp: number },
    reason: string,
    actor: AuthUser | null,
  ): Promise<void> {
    if (next.price > next.mrp) {
      throw new UnprocessableEntityException(`Price (${next.price}) cannot exceed MRP (${next.mrp})`);
    }
    if (next.price === variant.price && next.mrp === variant.mrp) return;
    await tx.productVariant.update({ where: { id: variant.id }, data: next });
    await tx.priceChange.create({
      data: {
        variantId: variant.id,
        oldPrice: variant.price,
        newPrice: next.price,
        oldMrp: variant.mrp,
        newMrp: next.mrp,
        reason,
        actorId: actor?.id ?? null,
      },
    });
  }

  /** Applies one adjustment to many variants atomically. All or nothing. */
  async bulkUpdate(dto: BulkPriceUpdateDto, actor: AuthUser) {
    const where: Prisma.ProductVariantWhereInput = {
      id: dto.variantIds ? { in: dto.variantIds } : undefined,
      productId: dto.productIds ? { in: dto.productIds } : undefined,
      product: {
        categoryId: dto.categoryId,
        brandId: dto.brandId,
      },
    };
    if (!dto.variantIds && !dto.productIds && !dto.categoryId && !dto.brandId) {
      throw new BadRequestException('Choose variants, products, a category or a brand');
    }
    return this.prisma.$transaction(
      async (tx) => {
        const variants = await tx.productVariant.findMany({ where, select: { id: true, price: true, mrp: true, productId: true, sku: true } });
        if (!variants.length) throw new NotFoundException('No variants match');
        if (variants.length > 5000) throw new BadRequestException('Update at most 5,000 variants at a time');
        const errors: string[] = [];
        for (const variant of variants) {
          const price = dto.field === 'MRP' ? variant.price : applyAdjustment(variant.price, dto.mode, dto.value);
          const mrp = dto.field === 'PRICE' ? variant.mrp : applyAdjustment(variant.mrp, dto.mode, dto.value);
          if (price > mrp) {
            errors.push(`${variant.sku}: price ${price} would exceed MRP ${mrp}`);
            continue;
          }
          await this.setPrice(tx, variant, { price, mrp }, dto.reason, actor);
        }
        if (errors.length) throw new UnprocessableEntityException(errors.slice(0, 20));
        for (const productId of new Set(variants.map((v) => v.productId))) {
          await this.refreshPriceRange(tx, productId);
        }
        return { updated: variants.length };
      },
      { timeout: 60_000 },
    );
  }

  async createSchedule(dto: CreatePriceScheduleDto) {
    if (dto.endsAt <= dto.startsAt) throw new BadRequestException('endsAt must be after startsAt');
    if ((dto.price === undefined) === (dto.discountBps === undefined)) {
      throw new BadRequestException('Give either price or discountBps');
    }
    const variants = await this.prisma.productVariant.findMany({
      where: dto.variantIds ? { id: { in: dto.variantIds } } : { productId: dto.productId },
      select: { id: true, price: true, mrp: true },
    });
    if (!variants.length) throw new NotFoundException('No variants match');
    const rows = variants.map((variant) => ({
      variantId: variant.id,
      price: dto.price ?? applyAdjustment(variant.price, 'PERCENT', -(dto.discountBps ?? 0)),
      startsAt: dto.startsAt,
      endsAt: dto.endsAt,
      label: dto.label ?? '',
    }));
    const tooHigh = rows.find((row) => row.price > variants.find((v) => v.id === row.variantId)!.mrp);
    if (tooHigh) throw new UnprocessableEntityException('A sale price cannot exceed MRP');
    await this.prisma.priceSchedule.createMany({ data: rows });
    return { created: rows.length };
  }
}
