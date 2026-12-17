import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { OrderStatus, Prisma } from '@brightxstain/database';
import { paginate, skipTake } from '../../common/dto/pagination.dto.js';
import { dateRange, parseSort, searchAny, toList } from '../../common/utils/query.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { StockService } from '../../inventory/stock.service.js';
import { LoyaltyService } from '../../loyalty/loyalty.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { refundableAmount, RefundsService } from '../refunds/refunds.service.js';
import { addOrderEvent, formatRupees, lockOrder } from './order-events.js';
import { canTransition, CUSTOMER_CANCELLABLE, STAFF_CANCELLABLE, STATUS_LABELS } from './order-state.js';
import type { OrderQueryDto } from './orders.dto.js';

type Tx = Prisma.TransactionClient;
interface Actor {
  id?: string | null;
  name: string;
}

const LIST_SELECT = {
  id: true,
  number: true,
  status: true,
  paymentStatus: true,
  paymentMethod: true,
  grandTotal: true,
  refundedTotal: true,
  placedAt: true,
  email: true,
  tags: true,
  channel: true,
  subtotal: true,
  discountTotal: true,
  shippingTotal: true,
  codFee: true,
  giftWrapFee: true,
  taxTotal: true,
  pointsDiscount: true,
  couponCode: true,
  warehouseId: true,
  shippingAddress: true,
  cancelReason: true,
  deliveredAt: true,
  updatedAt: true,
  customer: { select: { id: true, name: true } },
  _count: { select: { items: true } },
  // Full lines, so the admin can report on sales without loading each order.
  items: {
    select: { productId: true, variantId: true, sku: true, productName: true, variantTitle: true, imageUrl: true, unitPrice: true, quantity: true, total: true },
  },
} satisfies Prisma.OrderSelect;

/** What customers see in their order history (no staff tags or channel). */
const CUSTOMER_LIST_SELECT = {
  id: true,
  number: true,
  status: true,
  paymentStatus: true,
  paymentMethod: true,
  grandTotal: true,
  refundedTotal: true,
  placedAt: true,
  _count: { select: { items: true } },
  items: { select: { productName: true, imageUrl: true, quantity: true }, take: 3 },
} satisfies Prisma.OrderSelect;

const DETAIL_INCLUDE = {
  items: { orderBy: { id: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
  payments: { orderBy: { createdAt: 'asc' } },
  shipments: {
    orderBy: { createdAt: 'asc' },
    include: {
      carrier: { select: { name: true, code: true, trackingUrl: true } },
      items: true,
      events: { orderBy: { occurredAt: 'asc' } },
    },
  },
  returns: { orderBy: { createdAt: 'asc' }, include: { items: true } },
  refunds: { orderBy: { createdAt: 'asc' } },
  invoices: { orderBy: { issuedAt: 'asc' }, select: { id: true, number: true, type: true, grandTotal: true, issuedAt: true } },
} satisfies Prisma.OrderInclude;

type OrderDetail = Prisma.OrderGetPayload<{ include: typeof DETAIL_INCLUDE }>;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly coupons: CouponsService,
    private readonly loyalty: LoyaltyService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly notifications: NotificationsService,
    private readonly events: DomainEvents,
  ) {}

  /* ------------------------------ Customer ------------------------------ */

  async customerList(customerId: string, query: OrderQueryDto) {
    const where: Prisma.OrderWhereInput = { customerId, status: this.statusFilter(query.status) };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({ where, select: CUSTOMER_LIST_SELECT, orderBy: [{ placedAt: 'desc' }, { id: 'asc' }], ...skipTake(query) }),
      this.prisma.order.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async customerDetail(customerId: string, number: string) {
    const order = await this.prisma.order.findFirst({ where: { number, customerId }, include: DETAIL_INCLUDE });
    if (!order) throw new NotFoundException('Order not found');
    return this.forCustomer(order);
  }

  async cancelByCustomer(customerId: string, number: string, reason: string) {
    const order = await this.prisma.order.findFirst({ where: { number, customerId }, select: { id: true, status: true } });
    if (!order) throw new NotFoundException('Order not found');
    if (!CUSTOMER_CANCELLABLE.includes(order.status)) {
      throw new ConflictException('This order can no longer be cancelled. You can request a return after delivery.');
    }
    await this.cancel(order.id, reason, { name: 'Customer' }, CUSTOMER_CANCELLABLE);
    return this.customerDetail(customerId, number);
  }

  /** Public tracking by order number + email (no account needed). */
  async track(number: string, email: string) {
    const order = await this.prisma.order.findUnique({ where: { number }, include: DETAIL_INCLUDE });
    if (!order || order.email.toLowerCase() !== email) throw new NotFoundException('No order matches that number and email');
    const view = this.forCustomer(order);
    return {
      number: view.number,
      status: view.status,
      statusLabel: view.statusLabel,
      placedAt: view.placedAt,
      events: view.events,
      shipments: view.shipments,
      items: view.items.map((item) => ({ productName: item.productName, variantTitle: item.variantTitle, quantity: item.quantity, imageUrl: item.imageUrl })),
    };
  }

  /* -------------------------------- Staff ------------------------------- */

  async list(query: OrderQueryDto) {
    const where: Prisma.OrderWhereInput = {
      status: this.statusFilter(query.status),
      paymentStatus: toList(query.paymentStatus) ? { in: toList(query.paymentStatus) as never } : undefined,
      paymentMethod: toList(query.paymentMethod) ? { in: toList(query.paymentMethod) as never } : undefined,
      customerId: query.customerId,
      tags: query.tag ? { has: query.tag } : undefined,
      placedAt: dateRange(query.from, query.to),
      ...searchAny(query.q, ['number', 'email', 'phone', 'customer.name']),
    };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        select: LIST_SELECT,
        orderBy: parseSort(query.sort, ['placedAt', 'grandTotal', 'number', 'status'], '-placedAt'),
        ...skipTake(query),
      }),
      this.prisma.order.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async detail(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        ...DETAIL_INCLUDE,
        customer: { select: { id: true, name: true, email: true, phone: true, ordersCount: true, totalSpent: true } },
        allocations: true,
        redemption: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return { ...order, statusLabel: STATUS_LABELS[order.status], refundable: refundableAmount(order.payments) };
  }

  /** Manual fulfilment steps (processing / packed). Shipping states come from shipments. */
  async setStatus(id: string, status: 'PROCESSING' | 'PACKED', note: string | undefined, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, id);
      const order = await tx.order.findUnique({ where: { id } });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status === status) return;
      if (!canTransition(order.status, status)) {
        throw new ConflictException(`Cannot move an order from ${STATUS_LABELS[order.status]} to ${STATUS_LABELS[status]}`);
      }
      await tx.order.update({ where: { id }, data: { status } });
      await addOrderEvent(tx, id, { status, label: STATUS_LABELS[status], note, actorName: actor.name });
    });
    return this.detail(id);
  }

  async addNote(id: string, note: string, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id }, select: { id: true } });
      if (!order) throw new NotFoundException('Order not found');
      await addOrderEvent(tx, id, { label: 'Note added', note, actorName: actor.name, isPublic: false });
    });
    return this.detail(id);
  }

  async setTags(id: string, tags: string[]) {
    const clean = [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
    await this.prisma.order.update({ where: { id }, data: { tags: clean } });
    return this.detail(id);
  }

  async staffCancel(id: string, reason: string, actor: Actor) {
    await this.cancel(id, reason, actor, STAFF_CANCELLABLE);
    return this.detail(id);
  }

  async staffRefund(id: string, input: { amount?: number; reason: string; method?: 'ORIGINAL' | 'STORE_CREDIT' | 'BANK_TRANSFER' }, actor: Actor) {
    return this.refunds.create({ orderId: id, amount: input.amount, reason: input.reason, method: input.method, actor });
  }

  /**
   * Cancels an order before dispatch: releases reserved stock, gives back the
   * coupon use and redeemed points, closes open payment attempts, then refunds
   * whatever was captured (outside the transaction, via the gateway).
   */
  async cancel(id: string, reason: string, actor: Actor, allowed: readonly OrderStatus[]): Promise<void> {
    const order = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, id);
      const current = await tx.order.findUnique({ where: { id }, include: { payments: true } });
      if (!current) throw new NotFoundException('Order not found');
      if (current.status === 'CANCELLED') throw new ConflictException('This order is already cancelled');
      if (!allowed.includes(current.status)) {
        throw new ConflictException(`An order that is ${STATUS_LABELS[current.status].toLowerCase()} cannot be cancelled`);
      }
      await this.releaseOrder(tx, current, reason, actor);
      return current;
    });

    const refundable = refundableAmount(order.payments);
    if (refundable > 0) {
      await this.refunds
        .create({ orderId: id, amount: refundable, reason: `Order cancelled: ${reason}`, actor })
        .catch((error: unknown) => this.logger.error({ err: error, order: order.number }, 'Refund after cancellation failed'));
    }
    this.events.emit('order.cancelled', { orderId: id });
    void this.notifyCancelled(id, refundable);
  }

  /** Unpaid online orders past the reservation window are cancelled (stock goes back). */
  async expireUnpaid(olderThanMinutes: number): Promise<number> {
    const cutoff = new Date(Date.now() - olderThanMinutes * 60_000);
    const stale = await this.prisma.order.findMany({
      where: { status: 'PENDING', paymentMethod: { not: 'COD' }, placedAt: { lt: cutoff } },
      select: { id: true },
      take: 100,
    });
    let expired = 0;
    for (const { id } of stale) {
      try {
        await this.prisma.$transaction(async (tx) => {
          await lockOrder(tx, id);
          const order = await tx.order.findUniqueOrThrow({ where: { id } });
          if (order.status !== 'PENDING') return; // paid in the meantime
          await this.releaseOrder(tx, order, 'Payment not completed in time', { name: 'System' });
          expired += 1;
        });
      } catch (error) {
        this.logger.error({ err: error, orderId: id }, 'Could not expire order');
      }
    }
    return expired;
  }

  private async releaseOrder(tx: Tx, order: { id: string; number: string; customerId: string; pointsRedeemed: number }, reason: string, actor: Actor) {
    await this.stock.release(tx, order.id, order.number, actor);
    await this.coupons.void(tx, order.id);
    if (order.pointsRedeemed > 0) {
      await this.loyalty.post(tx, {
        customerId: order.customerId,
        type: 'ADJUST',
        points: order.pointsRedeemed,
        reason: `Points returned: order ${order.number} cancelled`,
        orderId: order.id,
        actorName: actor.name,
      });
    }
    await this.payments.closeOpenAttempts(tx, order.id);
    await tx.order.update({
      where: { id: order.id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason.slice(0, 300) },
    });
    await addOrderEvent(tx, order.id, { status: 'CANCELLED', label: 'Order cancelled', note: reason, actorName: actor.name });
  }

  private async notifyCancelled(orderId: string, refunded: number) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { customer: true } });
    if (!order) return;
    await this.notifications.send('order.cancelled', {
      audience: 'CUSTOMER',
      recipientId: order.customerId,
      email: order.email,
      phone: order.phone,
      data: {
        name: order.customer.name,
        orderNumber: order.number,
        refundNote: refunded > 0 ? `A refund of ${formatRupees(refunded)} has been initiated.` : '',
      },
    });
  }

  private statusFilter(status?: string) {
    const list = toList(status);
    if (!list) return undefined;
    const valid = Object.keys(STATUS_LABELS);
    const invalid = list.filter((s) => !valid.includes(s));
    if (invalid.length) throw new UnprocessableEntityException(`Unknown status: ${invalid.join(', ')}`);
    return { in: list as OrderStatus[] };
  }

  /** Customer view: hides internal notes, allocations and gateway internals. */
  private forCustomer(order: OrderDetail) {
    return {
      id: order.id,
      number: order.number,
      status: order.status,
      statusLabel: STATUS_LABELS[order.status],
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      placedAt: order.placedAt,
      deliveredAt: order.deliveredAt,
      cancelledAt: order.cancelledAt,
      cancelReason: order.cancelReason,
      email: order.email,
      phone: order.phone,
      subtotal: order.subtotal,
      discountTotal: order.discountTotal,
      couponCode: order.couponCode,
      shippingTotal: order.shippingTotal,
      codFee: order.codFee,
      giftWrapFee: order.giftWrapFee,
      taxTotal: order.taxTotal,
      pointsRedeemed: order.pointsRedeemed,
      pointsDiscount: order.pointsDiscount,
      pointsEarned: order.pointsEarned,
      grandTotal: order.grandTotal,
      refundedTotal: order.refundedTotal,
      shippingAddress: order.shippingAddress,
      billingAddress: order.billingAddress,
      giftWrap: order.giftWrap,
      expressShipping: order.expressShipping,
      customerNote: order.customerNote,
      canCancel: CUSTOMER_CANCELLABLE.includes(order.status),
      canPay: order.status === 'PENDING' && order.paymentMethod !== 'COD',
      items: order.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        variantId: item.variantId,
        productName: item.productName,
        brandName: item.brandName,
        variantTitle: item.variantTitle,
        sku: item.sku,
        imageUrl: item.imageUrl,
        unitPrice: item.unitPrice,
        mrp: item.mrp,
        quantity: item.quantity,
        discount: item.discount,
        total: item.total,
        gstRateBps: item.gstRateBps,
        shippedQuantity: item.shippedQuantity,
        returnedQuantity: item.returnedQuantity,
      })),
      events: order.events
        .filter((event) => event.isPublic)
        .map((event) => ({ status: event.status, label: event.label, note: event.note, createdAt: event.createdAt })),
      shipments: order.shipments
        .filter((s) => s.status !== 'CANCELLED')
        .map((s) => ({
          id: s.id,
          awb: s.awb,
          carrier: s.carrier.name,
          trackingUrl: s.carrier.trackingUrl?.replace('{awb}', encodeURIComponent(s.awb)) ?? null,
          status: s.status,
          eta: s.eta,
          shippedAt: s.shippedAt,
          deliveredAt: s.deliveredAt,
          items: s.items.map((i) => ({ orderItemId: i.orderItemId, quantity: i.quantity })),
          events: s.events.map((e) => ({ status: e.status, location: e.location, description: e.description, occurredAt: e.occurredAt })),
        })),
      returns: order.returns.map((r) => ({
        id: r.id,
        number: r.number,
        status: r.status,
        reason: r.reason,
        resolution: r.resolution,
        refundAmount: r.refundAmount,
        createdAt: r.createdAt,
        items: r.items.map((i) => ({ orderItemId: i.orderItemId, quantity: i.quantity, amount: i.amount })),
      })),
      refunds: order.refunds.map((r) => ({
        number: r.number,
        amount: r.amount,
        method: r.method,
        status: r.status,
        createdAt: r.createdAt,
        processedAt: r.processedAt,
      })),
      invoices: order.invoices.map((i) => ({ id: i.id, number: i.number, type: i.type, issuedAt: i.issuedAt, grandTotal: i.grandTotal })),
    };
  }
}
