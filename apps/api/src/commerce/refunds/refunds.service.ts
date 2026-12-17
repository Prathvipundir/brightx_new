import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma, RefundMethod } from '@brightxstain/database';
import { DomainEvents } from '../../common/events/domain-events.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { pointsToReverse } from '../../loyalty/loyalty.math.js';
import { LoyaltyService } from '../../loyalty/loyalty.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { nextRefundNumber } from '../numbering.js';
import { addOrderEvent, formatRupees, lockOrder } from '../orders/order-events.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/providers/payment-provider.js';

type Tx = Prisma.TransactionClient;

export interface CreateRefundInput {
  orderId: string;
  /** Defaults to everything still refundable. */
  amount?: number;
  reason: string;
  method?: RefundMethod;
  returnId?: string | null;
  actor: { id?: string | null; name: string };
}

/** Amount captured and not yet refunded, across all payments of an order. */
export function refundableAmount(payments: { status: string; amount: number; refundedAmount: number }[]): number {
  return payments
    .filter((p) => ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(p.status))
    .reduce((sum, p) => sum + p.amount - p.refundedAmount, 0);
}

/**
 * Refund workflow:
 *   1. (transaction, order row locked) validate the amount against what was
 *      captured, create the refund as PENDING and reserve the amount on the
 *      order and payment, so concurrent refunds cannot over-refund;
 *   2. call the gateway outside the transaction (never hold locks over network I/O);
 *   3. (transaction) finalise: PROCESSED + payment/order status, credit note,
 *      loyalty reversal, or FAILED with the reservation rolled back.
 * STORE_CREDIT refunds become loyalty points immediately; BANK_TRANSFER refunds
 * (COD orders) wait for staff to record the transfer reference.
 */
@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly invoices: InvoicesService,
    private readonly loyalty: LoyaltyService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly events: DomainEvents,
  ) {}

  async create(input: CreateRefundInput) {
    const prepared = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, input.orderId);
      const order = await tx.order.findUnique({ where: { id: input.orderId }, include: { payments: true } });
      if (!order) throw new NotFoundException('Order not found');
      const refundable = refundableAmount(order.payments);
      const amount = input.amount ?? refundable;
      if (amount <= 0) throw new UnprocessableEntityException('Nothing has been paid on this order yet');
      if (amount > refundable) {
        throw new UnprocessableEntityException(`At most ${formatRupees(refundable)} can be refunded`);
      }

      const captured = order.payments
        .filter((p) => ['CAPTURED', 'PARTIALLY_REFUNDED'].includes(p.status) && p.amount - p.refundedAmount >= amount)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      const online = captured && captured.provider !== 'cod' && captured.providerPaymentId;
      const method: RefundMethod = input.method ?? (online ? 'ORIGINAL' : 'BANK_TRANSFER');
      if (method === 'ORIGINAL' && !online) {
        throw new BadRequestException('This order was not paid online. Refund by bank transfer or store credit.');
      }
      if (!captured) throw new UnprocessableEntityException('No single payment covers this amount. Split the refund.');

      const refund = await tx.refund.create({
        data: {
          number: await nextRefundNumber(tx),
          orderId: order.id,
          paymentId: captured.id,
          returnId: input.returnId ?? null,
          amount,
          method,
          reason: input.reason.slice(0, 300),
          createdById: input.actor.id ?? null,
        },
      });
      await tx.order.update({ where: { id: order.id }, data: { refundedTotal: { increment: amount } } });
      await tx.payment.update({ where: { id: captured.id }, data: { refundedAmount: { increment: amount } } });
      await addOrderEvent(tx, order.id, {
        label: `Refund ${refund.number} of ${formatRupees(amount)} initiated`,
        note: input.reason,
        actorName: input.actor.name,
      });

      if (method === 'STORE_CREDIT') {
        const { pointValuePaise } = await this.settings.get('loyalty');
        await this.loyalty.post(tx, {
          customerId: order.customerId,
          type: 'ADJUST',
          points: Math.floor(amount / pointValuePaise),
          reason: `Store credit for refund ${refund.number}`,
          orderId: order.id,
          actorName: input.actor.name,
        });
        await this.finalise(tx, refund.id, null);
      }
      return { refund, providerPaymentId: captured.providerPaymentId };
    });

    if (prepared.refund.method === 'ORIGINAL') {
      try {
        const result = await this.provider.refund({
          providerPaymentId: prepared.providerPaymentId!,
          amount: prepared.refund.amount,
          notes: { refund: prepared.refund.number },
        });
        if (result.status === 'processed') {
          await this.prisma.$transaction((tx) => this.finalise(tx, prepared.refund.id, result.reference));
        } else {
          await this.prisma.refund.update({ where: { id: prepared.refund.id }, data: { providerReference: result.reference } });
        }
      } catch (error) {
        this.logger.error({ err: error, refund: prepared.refund.number }, 'Gateway refund failed');
        await this.fail(prepared.refund.id, (error as Error).message);
      }
    }
    const refund = await this.prisma.refund.findUniqueOrThrow({ where: { id: prepared.refund.id } });
    if (refund.status === 'PROCESSED') void this.notifyProcessed(refund.id);
    return refund;
  }

  /** Staff record a completed bank transfer for a PENDING refund. */
  async markProcessed(refundId: string, reference: string) {
    const refund = await this.prisma.refund.findUnique({ where: { id: refundId } });
    if (!refund) throw new NotFoundException('Refund not found');
    if (refund.status !== 'PENDING') throw new ConflictException(`This refund is already ${refund.status.toLowerCase()}`);
    await this.prisma.$transaction((tx) => this.finalise(tx, refundId, reference));
    void this.notifyProcessed(refundId);
    return this.prisma.refund.findUniqueOrThrow({ where: { id: refundId } });
  }

  /** Retries a FAILED gateway refund as a new refund for the same amount. */
  async retry(refundId: string, actor: { id?: string | null; name: string }) {
    const refund = await this.prisma.refund.findUnique({ where: { id: refundId } });
    if (!refund) throw new NotFoundException('Refund not found');
    if (refund.status !== 'FAILED') throw new ConflictException('Only failed refunds can be retried');
    return this.create({
      orderId: refund.orderId,
      amount: refund.amount,
      reason: `Retry of ${refund.number}: ${refund.reason}`,
      method: refund.method,
      returnId: refund.returnId,
      actor,
    });
  }

  /** Gateway webhook: an asynchronous refund settled. Idempotent. */
  async onGatewayProcessed(providerRefundId: string): Promise<void> {
    const refund = await this.prisma.refund.findFirst({ where: { providerReference: providerRefundId } });
    if (!refund || refund.status !== 'PENDING') return;
    await this.prisma.$transaction((tx) => this.finalise(tx, refund.id, providerRefundId));
    void this.notifyProcessed(refund.id);
  }

  async onGatewayFailed(providerRefundId: string, reason: string): Promise<void> {
    const refund = await this.prisma.refund.findFirst({ where: { providerReference: providerRefundId } });
    if (refund?.status === 'PENDING') await this.fail(refund.id, reason);
  }

  /** Marks a refund processed and updates everything that depends on it. */
  private async finalise(tx: Tx, refundId: string, reference: string | null): Promise<void> {
    const { count } = await tx.refund.updateMany({
      where: { id: refundId, status: 'PENDING' },
      data: { status: 'PROCESSED', processedAt: new Date(), providerReference: reference ?? undefined },
    });
    if (!count) return; // already finalised
    const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
    await lockOrder(tx, refund.orderId);

    if (refund.paymentId) {
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: refund.paymentId } });
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: payment.refundedAmount >= payment.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
      });
    }
    const order = await tx.order.findUniqueOrThrow({ where: { id: refund.orderId }, include: { payments: true } });
    const captured = order.payments
      .filter((p) => ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(p.status))
      .reduce((sum, p) => sum + p.amount, 0);
    await tx.order.update({
      where: { id: order.id },
      data: { paymentStatus: order.refundedTotal >= captured ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
    });

    // Points earned on a delivered order are taken back pro rata; spend is reduced.
    if (order.status === 'DELIVERED' || order.status === 'RETURNED') {
      const eligible = order.grandTotal - order.shippingTotal - order.codFee - order.giftWrapFee;
      const reverse = pointsToReverse(order.pointsEarned, refund.amount, eligible);
      if (reverse > 0) {
        await this.loyalty.post(tx, {
          customerId: order.customerId,
          type: 'REVERSE',
          points: -reverse,
          reason: `Points reversed for refund ${refund.number}`,
          orderId: order.id,
          clamp: true,
        });
      }
      await tx.$executeRaw`
        UPDATE customers SET total_spent = GREATEST(total_spent - ${refund.amount}, 0)
        WHERE id = ${order.customerId}::uuid`;
      await this.loyalty.recalculateTier(tx, order.customerId);
    }
    if (refund.returnId) {
      await tx.returnRequest.update({ where: { id: refund.returnId }, data: { status: 'REFUNDED' } });
    }
    await this.invoices.issueCreditNote(tx, refund.id);
    await addOrderEvent(tx, order.id, { label: `Refund ${refund.number} of ${formatRupees(refund.amount)} processed` });
  }

  private async fail(refundId: string, reason: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.refund.updateMany({
        where: { id: refundId, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: reason.slice(0, 300) },
      });
      if (!count) return;
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
      await lockOrder(tx, refund.orderId);
      await tx.order.update({ where: { id: refund.orderId }, data: { refundedTotal: { decrement: refund.amount } } });
      if (refund.paymentId) {
        await tx.payment.update({ where: { id: refund.paymentId }, data: { refundedAmount: { decrement: refund.amount } } });
      }
      await addOrderEvent(tx, refund.orderId, {
        label: `Refund ${refund.number} failed`,
        note: reason,
        isPublic: false,
      });
    });
    await this.notifications.notifyStaff({
      event: 'refund.failed',
      title: 'Refund failed',
      body: reason.slice(0, 200),
      href: `/refunds/${refundId}`,
    });
  }

  private async notifyProcessed(refundId: string): Promise<void> {
    const refund = await this.prisma.refund.findUnique({
      where: { id: refundId },
      include: { order: { include: { customer: true } } },
    });
    if (!refund) return;
    this.events.emit('refund.processed', { refundId: refund.id, orderId: refund.orderId });
    await this.notifications.send('refund.processed', {
      audience: 'CUSTOMER',
      recipientId: refund.order.customerId,
      email: refund.order.email,
      phone: refund.order.phone,
      data: { name: refund.order.customer.name, amount: formatRupees(refund.amount), orderNumber: refund.order.number },
    });
  }
}
