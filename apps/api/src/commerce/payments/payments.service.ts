import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, type PaymentMethod } from '@brightxstain/database';
import { paginate, skipTake } from '../../common/dto/pagination.dto.js';
import { dateRange, parseSort, searchAny, toList } from '../../common/utils/query.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { addOrderEvent, formatRupees, lockOrder } from '../orders/order-events.js';
import { RefundsService } from '../refunds/refunds.service.js';
import type { PaymentQueryDto } from './payments.dto.js';
import { MockPaymentProvider } from './providers/mock.provider.js';
import { PaymentGateway } from './providers/provider.factory.js';
import { PAYMENT_PROVIDER, PaymentGatewayError, type PaymentProvider } from './providers/payment-provider.js';

type Tx = Prisma.TransactionClient;

export interface CheckoutSession {
  paymentId: string;
  provider: string;
  amount: number;
  currency: string;
  /** Data the storefront passes to the gateway's checkout widget. */
  checkout: Record<string, unknown>;
}

/**
 * Online payments: create a gateway order per attempt, verify the checkout
 * signature, capture idempotently (callback and webhook may both arrive), and
 * record failures. COD payments are recorded at placement and captured on delivery.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly refunds: RefundsService,
    private readonly notifications: NotificationsService,
    private readonly events: DomainEvents,
  ) {}

  get providerName(): string {
    return this.provider.name;
  }

  /**
   * Starts a payment attempt for an unpaid online order. Called after the order
   * transaction commits (no network I/O inside transactions) and again on retry.
   */
  async startAttempt(orderId: string, customerId?: string): Promise<CheckoutSession> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { payments: true } });
    if (!order || (customerId && order.customerId !== customerId)) throw new NotFoundException('Order not found');
    if (order.paymentMethod === 'COD') throw new BadRequestException('Cash on delivery orders are paid on delivery');
    if (order.status !== 'PENDING') {
      throw new ConflictException(order.status === 'CANCELLED' ? 'This order was cancelled' : 'This order is already paid');
    }
    if (order.payments.some((p) => p.status === 'CAPTURED')) throw new ConflictException('This order is already paid');

    // Reuse an open attempt (same amount) instead of creating gateway orders on every click.
    const open = order.payments.find((p) => p.status === 'PENDING' && p.providerOrderId && p.provider === this.provider.name);
    if (open && open.amount === order.grandTotal) {
      return this.session(open.id, open.providerOrderId!, open.amount, order.currency);
    }

    const attempt = order.payments.length + 1;
    let gatewayOrder;
    try {
      gatewayOrder = await this.provider.createOrder({
        amount: order.grandTotal,
        currency: order.currency,
        receipt: `${order.number}-${attempt}`,
        notes: { orderNumber: order.number, attempt: String(attempt) },
      });
    } catch (error) {
      this.logger.error({ err: error, order: order.number }, 'Could not create gateway order');
      throw new UnprocessableEntityException(
        error instanceof PaymentGatewayError && error.retryable
          ? 'The payment gateway is not responding. Please try again in a moment.'
          : 'We could not start the payment. Please try again or choose cash on delivery.',
      );
    }
    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        provider: this.provider.name,
        method: order.paymentMethod,
        amount: order.grandTotal,
        currency: order.currency,
        providerOrderId: gatewayOrder.providerOrderId,
      },
    });
    return {
      paymentId: payment.id,
      provider: this.provider.name,
      amount: payment.amount,
      currency: payment.currency,
      checkout: gatewayOrder.checkout,
    };
  }

  /** Storefront callback after the gateway checkout succeeds. Signature-verified. */
  async confirm(customerId: string, input: { providerOrderId: string; providerPaymentId: string; signature: string }) {
    const payment = await this.prisma.payment.findUnique({
      where: { providerOrderId: input.providerOrderId },
      include: { order: { select: { customerId: true, number: true } } },
    });
    if (!payment || payment.order.customerId !== customerId) throw new NotFoundException('Payment not found');
    if (!this.provider.verifyPaymentSignature(input)) {
      this.logger.warn({ order: payment.order.number }, 'Payment signature mismatch');
      await this.fail(input.providerOrderId, 'Payment signature verification failed', input.providerPaymentId);
      throw new UnauthorizedException('Payment verification failed');
    }
    await this.capture({ providerOrderId: input.providerOrderId, providerPaymentId: input.providerPaymentId });
    return this.orderPaymentState(payment.orderId);
  }

  /** Customer closed the checkout or the gateway declined. The order stays payable until it expires. */
  async reportFailure(customerId: string, providerOrderId: string, reason: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { providerOrderId },
      include: { order: { select: { customerId: true } } },
    });
    if (!payment || payment.order.customerId !== customerId) throw new NotFoundException('Payment not found');
    await this.fail(providerOrderId, reason.slice(0, 300) || 'Payment was not completed');
    return this.orderPaymentState(payment.orderId);
  }

  /**
   * Marks a gateway payment captured. Idempotent: the browser callback and the
   * webhook can both call this, in either order. A payment that arrives after
   * the order expired is refunded automatically.
   */
  async capture(input: { providerOrderId: string; providerPaymentId: string; amount?: number; fee?: number }): Promise<void> {
    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { providerOrderId: input.providerOrderId } });
      if (!payment) throw new NotFoundException('Payment not found');
      await lockOrder(tx, payment.orderId);
      const current = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
      if (['CAPTURED', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(current.status)) return { kind: 'duplicate' as const };
      if (input.amount !== undefined && input.amount !== current.amount) {
        this.logger.error({ payment: current.id, expected: current.amount, got: input.amount }, 'Captured amount mismatch');
        throw new UnprocessableEntityException('Captured amount does not match the order');
      }
      await tx.payment.update({
        where: { id: current.id },
        data: {
          status: 'CAPTURED',
          providerPaymentId: input.providerPaymentId,
          fee: input.fee ?? 0,
          capturedAt: new Date(),
          failureReason: null,
        },
      });
      const order = await tx.order.findUniqueOrThrow({ where: { id: current.orderId } });
      if (order.status === 'CANCELLED' || order.paymentStatus === 'PAID') {
        // Late or double payment: keep the money traceable and give it back.
        await addOrderEvent(tx, order.id, {
          label: `Payment of ${formatRupees(current.amount)} received after the order closed; refunding`,
          isPublic: false,
        });
        return { kind: 'late' as const, orderId: order.id, amount: current.amount };
      }
      await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'PAID', status: order.status === 'PENDING' ? 'CONFIRMED' : order.status },
      });
      await addOrderEvent(tx, order.id, { label: `Payment of ${formatRupees(current.amount)} received` });
      if (order.status === 'PENDING') {
        await addOrderEvent(tx, order.id, { status: 'CONFIRMED', label: 'Order confirmed' });
      }
      return { kind: 'captured' as const, orderId: order.id };
    });

    if (result.kind === 'captured') {
      this.events.emit('order.confirmed', { orderId: result.orderId });
      void this.sendConfirmation(result.orderId);
    } else if (result.kind === 'late') {
      await this.refunds
        .create({
          orderId: result.orderId,
          amount: result.amount,
          reason: 'Payment received after the order was closed',
          method: 'ORIGINAL',
          actor: { name: 'System' },
        })
        .catch((error: unknown) => this.logger.error({ err: error }, 'Automatic refund of late payment failed'));
    }
  }

  /** Records a failed attempt. Never overrides a captured payment. */
  async fail(providerOrderId: string, reason: string, providerPaymentId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { providerOrderId } });
      if (!payment) return;
      await lockOrder(tx, payment.orderId);
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: ['PENDING', 'AUTHORIZED'] } },
        data: { status: 'FAILED', failureReason: reason.slice(0, 300) },
      });
      if (!count) return;
      const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
      if (order.paymentStatus === 'PENDING') {
        await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'FAILED' } });
      }
      await addOrderEvent(tx, order.id, {
        label: 'Payment attempt failed',
        note: providerPaymentId ? `${reason} (${providerPaymentId})` : reason,
      });
    });
  }

  /**
   * Gateway webhook. The signature is checked against the exact raw body; each
   * event is stored once (provider + event id) so retries are harmless.
   */
  async handleWebhook(provider: string, rawBody: Buffer | undefined, signature: string | undefined, body: unknown, eventId?: string) {
    if (provider !== this.provider.name) throw new NotFoundException('Unknown payment provider');
    if (!rawBody || !signature || !this.provider.verifyWebhookSignature(rawBody, signature)) {
      this.logger.warn({ provider }, 'Rejected webhook with an invalid signature');
      throw new UnauthorizedException('Invalid webhook signature');
    }
    const parsed = this.provider.parseWebhook(body, eventId);
    let stored;
    try {
      stored = await this.prisma.paymentWebhookEvent.create({
        data: { provider, eventId: parsed.eventId, type: parsed.type, payload: body as Prisma.InputJsonValue },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.paymentWebhookEvent.findUnique({
          where: { provider_eventId: { provider, eventId: parsed.eventId } },
        });
        if (existing?.processedAt) return { received: true, duplicate: true };
        stored = existing!;
      } else {
        throw error;
      }
    }

    const outcome = parsed.outcome;
    switch (outcome.kind) {
      case 'captured':
        await this.capture(outcome).catch((error: unknown) => {
          if (!(error instanceof NotFoundException)) throw error;
          this.logger.warn({ providerOrderId: outcome.providerOrderId }, 'Webhook for an unknown payment');
        });
        break;
      case 'failed':
        await this.fail(outcome.providerOrderId, outcome.reason, outcome.providerPaymentId);
        break;
      case 'refund-processed':
        await this.refunds.onGatewayProcessed(outcome.providerRefundId);
        break;
      case 'refund-failed':
        await this.refunds.onGatewayFailed(outcome.providerRefundId, outcome.reason);
        break;
      default:
        break;
    }
    await this.prisma.paymentWebhookEvent.update({ where: { id: stored.id }, data: { processedAt: new Date() } });
    return { received: true, duplicate: false };
  }

  /** Development only: produce what the mock gateway's checkout would return. */
  simulate(providerOrderId: string, outcome: 'success' | 'failure') {
    const active = this.provider instanceof PaymentGateway ? this.provider.active : this.provider;
    if (!(active instanceof MockPaymentProvider)) {
      throw new ForbiddenException('Simulation is only available with the mock payment provider');
    }
    if (outcome === 'failure') return { providerOrderId, outcome };
    return { providerOrderId, outcome, ...active.simulatePayment(providerOrderId) };
  }

  /* -------------------------------- COD -------------------------------- */

  /** Records the COD payment at order placement (inside the order transaction). */
  createCod(tx: Tx, orderId: string, amount: number) {
    return tx.payment.create({ data: { orderId, provider: 'cod', method: 'COD' satisfies PaymentMethod, amount } });
  }

  /** Cash collected on delivery (inside the delivery transaction). */
  async captureCod(tx: Tx, orderId: string): Promise<void> {
    const { count } = await tx.payment.updateMany({
      where: { orderId, provider: 'cod', status: 'PENDING' },
      data: { status: 'CAPTURED', capturedAt: new Date() },
    });
    if (count) {
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'PAID' } });
      await addOrderEvent(tx, orderId, { label: 'Cash collected on delivery', isPublic: false });
    }
  }

  /** Order cancelled: open attempts can no longer be paid. */
  async closeOpenAttempts(tx: Tx, orderId: string): Promise<void> {
    await tx.payment.updateMany({
      where: { orderId, status: 'PENDING' },
      data: { status: 'FAILED', failureReason: 'Order cancelled' },
    });
  }

  /* ------------------------------- Admin ------------------------------- */

  async list(query: PaymentQueryDto) {
    const where: Prisma.PaymentWhereInput = {
      status: toList(query.status) ? { in: toList(query.status) as never } : undefined,
      provider: toList(query.provider) ? { in: toList(query.provider)! } : undefined,
      method: toList(query.method) ? { in: toList(query.method) as never } : undefined,
      createdAt: dateRange(query.from, query.to),
      ...searchAny(query.q, ['providerPaymentId', 'providerOrderId', 'order.number', 'order.email']),
    };
    const [rows, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        orderBy: parseSort(query.sort, ['createdAt', 'amount', 'status', 'capturedAt']),
        include: { order: { select: { id: true, number: true, email: true, status: true } } },
        ...skipTake(query),
      }),
      this.prisma.payment.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async get(id: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: { order: { select: { id: true, number: true, email: true, status: true, grandTotal: true } }, refunds: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  /* ------------------------------ Helpers ------------------------------ */

  private session(paymentId: string, providerOrderId: string, amount: number, currency: string): CheckoutSession {
    return {
      paymentId,
      provider: this.provider.name,
      amount,
      currency,
      checkout: { provider: this.provider.name, orderId: providerOrderId, amount, currency, ...(this.provider.publicKeyId ? { keyId: this.provider.publicKeyId } : {}) },
    };
  }

  private async orderPaymentState(orderId: string) {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { number: true, status: true, paymentStatus: true, grandTotal: true },
    });
    return order;
  }

  async sendConfirmation(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { customer: true } });
    if (!order) return;
    await this.notifications.send('order.placed', {
      audience: 'CUSTOMER',
      recipientId: order.customerId,
      email: order.email,
      phone: order.phone,
      data: { name: order.customer.name, orderNumber: order.number, total: formatRupees(order.grandTotal) },
    });
    await this.notifications.notifyStaff({
      event: 'order.placed',
      title: `New order ${order.number}`,
      body: `${order.customer.name} · ${formatRupees(order.grandTotal)} · ${order.paymentMethod}`,
      href: `/orders/${order.id}`,
    });
  }
}
