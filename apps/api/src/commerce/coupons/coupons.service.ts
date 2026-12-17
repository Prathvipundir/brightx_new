import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { Prisma } from '@brightxstain/database';
import { PrismaService } from '../../prisma/prisma.service.js';
import { couponDiscount, type CouponEffect, isEligible } from '../pricing-engine.js';
import { checkCoupon } from './coupon-rules.js';

type Tx = Prisma.TransactionClient;

export interface CouponLine {
  categoryId: string;
  brandId: string;
  gross: number;
}

export interface CouponResolution {
  effect: CouponEffect | null;
  couponId: string | null;
  /** Shown to the customer when a typed code cannot be used. */
  message: string | null;
  valid: boolean;
  automatic: boolean;
}

const COUPON_INCLUDE = { categories: { select: { id: true } }, brands: { select: { id: true } } } as const;
type CouponWithScope = Prisma.CouponGetPayload<{ include: typeof COUPON_INCLUDE }>;

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves the coupon for a cart: the typed code if it is valid, otherwise the
   * best active automatic promotion (if any).
   */
  async resolve(
    code: string | null | undefined,
    ctx: { customerId?: string | null; lines: CouponLine[] },
    tx: Tx = this.prisma,
  ): Promise<CouponResolution> {
    const subtotal = ctx.lines.reduce((sum, line) => sum + line.gross, 0);
    const counts = async () => ({
      customerOrders: ctx.customerId
        ? await tx.order.count({ where: { customerId: ctx.customerId, status: { not: 'CANCELLED' } } })
        : 0,
    });

    if (code) {
      const coupon = await tx.coupon.findUnique({
        where: { code: code.trim().toUpperCase() },
        include: COUPON_INCLUDE,
      });
      if (!coupon || coupon.kind !== 'COUPON') {
        return { effect: null, couponId: null, message: 'This code is not valid', valid: false, automatic: false };
      }
      const effect = toEffect(coupon);
      const eligibleSubtotal = ctx.lines.filter((l) => isEligible(l, effect)).reduce((s, l) => s + l.gross, 0);
      const check = checkCoupon(coupon, {
        now: new Date(),
        subtotal,
        eligibleSubtotal,
        customerId: ctx.customerId,
        customerRedemptions: await this.redemptions(tx, coupon.id, ctx.customerId),
        ...(await counts()),
      });
      return check.ok
        ? { effect, couponId: coupon.id, message: null, valid: true, automatic: false }
        : { effect: null, couponId: null, message: check.reason, valid: false, automatic: false };
    }

    // Best automatic promotion.
    const now = new Date();
    const promotions = await tx.coupon.findMany({
      where: {
        kind: 'AUTOMATIC',
        status: 'ACTIVE',
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        ],
      },
      include: COUPON_INCLUDE,
    });
    let best: { coupon: CouponWithScope; discount: number } | null = null;
    const { customerOrders } = promotions.length ? await counts() : { customerOrders: 0 };
    for (const coupon of promotions) {
      const effect = toEffect(coupon);
      const eligibleSubtotal = ctx.lines.filter((l) => isEligible(l, effect)).reduce((s, l) => s + l.gross, 0);
      const check = checkCoupon(
        { ...coupon, perCustomerLimit: ctx.customerId ? coupon.perCustomerLimit : 0 },
        {
          now,
          subtotal,
          eligibleSubtotal,
          customerId: ctx.customerId,
          customerOrders,
          customerRedemptions: await this.redemptions(tx, coupon.id, ctx.customerId),
        },
      );
      if (!check.ok) continue;
      const discount = couponDiscount(effect, eligibleSubtotal);
      if (!best || discount > best.discount) best = { coupon, discount };
    }
    return best
      ? { effect: toEffect(best.coupon), couponId: best.coupon.id, message: null, valid: true, automatic: true }
      : { effect: null, couponId: null, message: null, valid: true, automatic: false };
  }

  /**
   * Records a use inside the order transaction. The usage limit is enforced with
   * a conditional UPDATE so two orders cannot both take the last use.
   */
  async redeem(tx: Tx, input: { couponId: string; customerId: string; orderId: string; discount: number }): Promise<void> {
    const updated = await tx.$executeRaw`
      UPDATE coupons SET used_count = used_count + 1, updated_at = now()
      WHERE id = ${input.couponId}::uuid AND (usage_limit = 0 OR used_count < usage_limit)`;
    if (updated === 0) throw new UnprocessableEntityException('This code has just reached its usage limit');
    const coupon = await tx.coupon.findUniqueOrThrow({ where: { id: input.couponId } });
    if (coupon.perCustomerLimit > 0) {
      const used = await this.redemptions(tx, coupon.id, input.customerId);
      if (used >= coupon.perCustomerLimit) throw new UnprocessableEntityException("You've already used this code");
    }
    await tx.couponRedemption.create({ data: input });
  }

  /** Gives a use back when an order is cancelled. Idempotent. */
  async void(tx: Tx, orderId: string): Promise<void> {
    const redemption = await tx.couponRedemption.findUnique({ where: { orderId } });
    if (!redemption || redemption.voidedAt) return;
    await tx.couponRedemption.update({ where: { id: redemption.id }, data: { voidedAt: new Date() } });
    await tx.$executeRaw`
      UPDATE coupons SET used_count = GREATEST(used_count - 1, 0), updated_at = now()
      WHERE id = ${redemption.couponId}::uuid`;
  }

  private redemptions(tx: Tx, couponId: string, customerId?: string | null): Promise<number> {
    if (!customerId) return Promise.resolve(0);
    return tx.couponRedemption.count({ where: { couponId, customerId, voidedAt: null } });
  }
}

export function toEffect(coupon: CouponWithScope): CouponEffect {
  return {
    code: coupon.code ?? coupon.name,
    type: coupon.type,
    value: coupon.value,
    maxDiscount: coupon.maxDiscount,
    scope: coupon.scope,
    categoryIds: coupon.categories.map((c) => c.id),
    brandIds: coupon.brands.map((b) => b.id),
  };
}
