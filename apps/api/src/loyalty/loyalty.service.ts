import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type {
  LoyaltyTransactionType,
  LoyaltyTrigger,
  Prisma,
} from '@brightxstain/database';
import { SettingsService } from '../configuration/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { pointsForAmount, tierForSpend } from './loyalty.math.js';

export interface LedgerEntry {
  customerId: string;
  type: LoyaltyTransactionType;
  /** Signed amount. Negative entries fail when the balance is too low (unless `clamp`). */
  points: number;
  reason: string;
  orderId?: string | null;
  actorName?: string | null;
  /** For negative entries: take what is available instead of failing. */
  clamp?: boolean;
}

export interface Reward {
  id: string;
  title: string;
  description: string;
  cost: number;
  type: 'FIXED' | 'FREE_SHIPPING';
  /** Paise, for FIXED rewards. */
  value: number;
  minOrderAmount: number;
}

@Injectable()
export class LoyaltyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Posts a ledger entry and updates the denormalised balance atomically. Must
   * run inside the caller's transaction. Returns the points actually posted.
   */
  async post(tx: Prisma.TransactionClient, entry: LedgerEntry): Promise<number> {
    let points = entry.points;
    if (points === 0) return 0;

    if (points < 0) {
      if (entry.clamp) {
        const customer = await tx.customer.findUniqueOrThrow({
          where: { id: entry.customerId },
          select: { pointsBalance: true },
        });
        points = -Math.min(customer.pointsBalance, -points);
        if (points === 0) return 0;
      }
      // Conditional decrement: never lets the balance go below zero, even under concurrency.
      const { count } = await tx.customer.updateMany({
        where: { id: entry.customerId, pointsBalance: { gte: -points } },
        data: { pointsBalance: { increment: points } },
      });
      if (count === 0) throw new UnprocessableEntityException('Not enough loyalty points');
    } else {
      await tx.customer.update({
        where: { id: entry.customerId },
        data: { pointsBalance: { increment: points } },
      });
    }

    const { pointsBalance } = await tx.customer.findUniqueOrThrow({
      where: { id: entry.customerId },
      select: { pointsBalance: true },
    });
    const { pointsExpiryMonths } = await this.settings.get('loyalty');
    await tx.loyaltyTransaction.create({
      data: {
        customerId: entry.customerId,
        type: entry.type,
        points,
        balanceAfter: pointsBalance,
        reason: entry.reason.slice(0, 200),
        orderId: entry.orderId ?? null,
        actorName: entry.actorName ?? null,
        expiresAt: points > 0 ? addMonths(new Date(), pointsExpiryMonths) : null,
      },
    });
    return points;
  }

  /** Awards the fixed points of the active rule for `trigger` (signup, review, ...). */
  async awardTrigger(
    tx: Prisma.TransactionClient,
    customerId: string,
    trigger: Exclude<LoyaltyTrigger, 'ORDER'>,
    reason: string,
  ): Promise<number> {
    const rule = await this.activeRule(tx, trigger);
    if (!rule || rule.points <= 0) return 0;
    return this.post(tx, { customerId, type: 'EARN', points: rule.points, reason });
  }

  /** Points for a delivered order at the customer's tier rate and any active order rule multiplier. */
  async pointsForOrder(tx: Prisma.TransactionClient, customerId: string, eligibleAmount: number): Promise<number> {
    const customer = await tx.customer.findUniqueOrThrow({
      where: { id: customerId },
      include: { tier: true },
    });
    const tier =
      customer.tier ??
      (await tx.loyaltyTier.findFirst({ where: { status: 'ACTIVE' }, orderBy: { minSpend: 'asc' } }));
    if (!tier) return 0;
    const rule = await this.activeRule(tx, 'ORDER');
    if (!rule) return 0;
    return pointsForAmount(eligibleAmount, tier.pointsPer100, rule.multiplierBps);
  }

  /** Moves the customer to the highest tier their lifetime spend qualifies for. */
  async recalculateTier(tx: Prisma.TransactionClient, customerId: string): Promise<void> {
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
    const tiers = await tx.loyaltyTier.findMany({ where: { status: 'ACTIVE' } });
    const tier = tierForSpend(tiers, customer.totalSpent);
    if (tier && tier.id !== customer.tierId) {
      await tx.customer.update({ where: { id: customerId }, data: { tierId: tier.id } });
    }
  }

  async rewards(): Promise<Reward[]> {
    const block = await this.prisma.cmsBlock.findUnique({ where: { key: 'rewards' } });
    if (!block?.isActive || !Array.isArray(block.content)) return [];
    return (block.content as unknown as Reward[]).filter(
      (reward) => reward && typeof reward.cost === 'number' && reward.cost > 0,
    );
  }

  /**
   * Exchanges points for a single-use voucher code tied to the customer.
   * Points and voucher are written in one transaction.
   */
  async redeemReward(customerId: string, rewardId: string) {
    const reward = (await this.rewards()).find((item) => item.id === rewardId);
    if (!reward) throw new NotFoundException('Reward not found');
    return this.prisma.$transaction(async (tx) => {
      await this.post(tx, {
        customerId,
        type: 'REDEEM',
        points: -reward.cost,
        reason: `Redeemed: ${reward.title}`,
      });
      const code = `RW-${randomBytes(4).toString('hex').toUpperCase()}`;
      const coupon = await tx.coupon.create({
        data: {
          code,
          name: reward.title,
          description: reward.description,
          type: reward.type,
          value: reward.type === 'FIXED' ? reward.value : 0,
          minOrderAmount: reward.minOrderAmount,
          usageLimit: 1,
          perCustomerLimit: 1,
          customerId,
          combinable: false,
          endsAt: addMonths(new Date(), 3),
        },
      });
      return { code: coupon.code!, title: reward.title, expiresAt: coupon.endsAt, pointsSpent: reward.cost };
    });
  }

  private async activeRule(tx: Prisma.TransactionClient, trigger: LoyaltyTrigger) {
    const now = new Date();
    return tx.loyaltyRule.findFirst({
      where: {
        trigger,
        status: 'ACTIVE',
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        ],
      },
      orderBy: [{ multiplierBps: 'desc' }, { points: 'desc' }],
    });
  }

  assertAdjustment(points: number): void {
    if (!Number.isInteger(points) || points === 0) {
      throw new BadRequestException('points must be a non-zero whole number');
    }
  }
}

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}
