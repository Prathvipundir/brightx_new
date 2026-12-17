import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { OrderStatus, Prisma, ShipmentStatus } from '@brightxstain/database';
import { paginate, skipTake } from '../../common/dto/pagination.dto.js';
import { dateRange, parseSort, searchAny, toList } from '../../common/utils/query.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { StockService } from '../../inventory/stock.service.js';
import { LoyaltyService } from '../../loyalty/loyalty.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { IntegrationsService } from '../../integrations/integrations.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { serviceabilityFor } from '../checkout/checkout.service.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { addOrderEvent, formatRupees, lockOrder } from '../orders/order-events.js';
import { SHIPPABLE, STATUS_LABELS } from '../orders/order-state.js';
import { PaymentsService } from '../payments/payments.service.js';
import { RefundsService } from '../refunds/refunds.service.js';
import type { CreateShipmentDto, ShipmentEventDto, ShipmentQueryDto, TrackingStatus } from './shipments.dto.js';
import { toText } from '../../common/utils/text.js';

type Tx = Prisma.TransactionClient;
interface Actor {
  id?: string | null;
  name: string;
}

/** Allowed courier status moves. RTO = returned to origin. */
const SHIPMENT_FLOW: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  LABEL_CREATED: ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION', 'RTO'],
  PICKED_UP: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION', 'RTO'],
  IN_TRANSIT: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION', 'RTO'],
  OUT_FOR_DELIVERY: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION', 'RTO'],
  EXCEPTION: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION', 'RTO'],
  DELIVERED: [],
  RTO: [],
  CANCELLED: [],
};

export function canMoveShipment(from: ShipmentStatus, to: ShipmentStatus): boolean {
  return SHIPMENT_FLOW[from].includes(to);
}

/**
 * Order status implied by its items and shipments (pure, unit-tested).
 * Returns null when shipments do not decide the status (nothing shipped yet).
 */
export function deriveFulfilmentStatus(
  items: { quantity: number; shippedQuantity: number; returnedQuantity: number }[],
  shipments: { status: ShipmentStatus }[],
): OrderStatus | null {
  const live = shipments.filter((s) => s.status !== 'CANCELLED');
  if (!live.length) return null;
  const allShipped = items.every((i) => i.shippedQuantity >= i.quantity);
  const moving = live.filter((s) => s.status !== 'RTO');
  if (!moving.length) {
    return items.every((i) => i.returnedQuantity >= i.quantity) ? 'RETURNED' : allShipped ? 'SHIPPED' : 'PARTIALLY_SHIPPED';
  }
  if (!allShipped) return 'PARTIALLY_SHIPPED';
  if (moving.every((s) => s.status === 'DELIVERED')) return 'DELIVERED';
  if (moving.some((s) => s.status === 'OUT_FOR_DELIVERY')) return 'OUT_FOR_DELIVERY';
  return 'SHIPPED';
}

@Injectable()
export class ShipmentsService {
  private readonly logger = new Logger(ShipmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly invoices: InvoicesService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly loyalty: LoyaltyService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly integrations: IntegrationsService,
    private readonly events: DomainEvents,
  ) {}

  /* ------------------------------ Queries ------------------------------ */

  async list(query: ShipmentQueryDto) {
    const where: Prisma.ShipmentWhereInput = {
      status: toList(query.status) ? { in: toList(query.status) as ShipmentStatus[] } : undefined,
      carrierId: query.carrierId,
      createdAt: dateRange(query.from, query.to),
      ...searchAny(query.q, ['awb', 'order.number', 'order.email']),
    };
    const [rows, total] = await Promise.all([
      this.prisma.shipment.findMany({
        where,
        include: {
          carrier: { select: { name: true, code: true } },
          warehouse: { select: { code: true, name: true } },
          order: { select: { id: true, number: true, email: true, shippingAddress: true } },
          _count: { select: { items: true } },
          events: { orderBy: { occurredAt: 'desc' } },
        },
        orderBy: parseSort(query.sort, ['createdAt', 'status', 'eta', 'deliveredAt']),
        ...skipTake(query),
      }),
      this.prisma.shipment.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async get(id: string) {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id },
      include: {
        carrier: true,
        warehouse: { select: { id: true, code: true, name: true } },
        order: { select: { id: true, number: true, email: true, status: true, shippingAddress: true, paymentMethod: true } },
        items: { include: { orderItem: { select: { productName: true, variantTitle: true, sku: true, quantity: true } } } },
        events: { orderBy: { occurredAt: 'asc' } },
      },
    });
    if (!shipment) throw new NotFoundException('Shipment not found');
    return shipment;
  }

  /** What is left to ship for an order, per warehouse holding reservations. */
  async pending(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw new NotFoundException('Order not found');
    const reserved = await this.stock.reservedByWarehouse(this.prisma, orderId);
    const warehouses = await this.prisma.warehouse.findMany({
      where: { id: { in: [...new Set(reserved.map((r) => r.warehouseId))] } },
      select: { id: true, code: true, name: true },
    });
    return warehouses.map((warehouse) => ({
      warehouse,
      items: reserved
        .filter((r) => r.warehouseId === warehouse.id && r.quantity > 0)
        .map((r) => {
          const item = order.items.find((i) => i.id === r.orderItemId)!;
          return { orderItemId: item.id, productName: item.productName, variantTitle: item.variantTitle, sku: item.sku, quantity: r.quantity };
        }),
    }));
  }

  /* ----------------------------- Dispatch ------------------------------ */

  /**
   * Dispatches some or all of an order from one warehouse (partial fulfilment).
   * Commits the reserved stock, records the parcel contents, issues the tax
   * invoice on the first dispatch and moves the order to (partially) shipped.
   */
  async create(orderId: string, input: CreateShipmentDto, actor: Actor) {
    const carrierRow = await this.prisma.carrier.findUnique({ where: { id: input.carrierId } });
    if (!input.awb && carrierRow?.code === 'SHIPROCKET') {
      input = { ...input, awb: await this.bookWithShiprocket(orderId, input, actor) };
    }
    if (!input.awb) {
      throw new BadRequestException('Enter the AWB issued by the carrier (or book through an integrated carrier)');
    }
    const shipmentId = await this.prisma.$transaction(
      async (tx) => {
        await lockOrder(tx, orderId);
        const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true, shipments: true } });
        if (!order) throw new NotFoundException('Order not found');
        if (!SHIPPABLE.includes(order.status)) {
          throw new ConflictException(`An order that is ${STATUS_LABELS[order.status].toLowerCase()} cannot be shipped`);
        }
        if (order.paymentMethod !== 'COD' && order.paymentStatus !== 'PAID') {
          throw new ConflictException('This order has not been paid');
        }
        const carrier = await tx.carrier.findUnique({ where: { id: input.carrierId } });
        if (!carrier || carrier.status !== 'ACTIVE') throw new UnprocessableEntityException('Choose an active carrier');
        const isFirst = order.shipments.every((s) => s.status === 'CANCELLED');
        if (order.paymentMethod === 'COD' && isFirst && !carrier.codSupported) {
          throw new UnprocessableEntityException(`${carrier.name} does not collect cash on delivery`);
        }

        const reserved = await this.stock.reservedByWarehouse(tx, orderId);
        const warehouseIds = [...new Set(reserved.filter((r) => r.quantity > 0).map((r) => r.warehouseId))];
        const warehouseId = input.warehouseId ?? (warehouseIds.length === 1 ? warehouseIds[0] : undefined);
        if (!warehouseId) {
          throw new BadRequestException(
            warehouseIds.length ? 'Items are reserved in several warehouses: choose one' : 'Nothing is left to ship',
          );
        }
        const lines =
          input.items ??
          reserved.filter((r) => r.warehouseId === warehouseId && r.quantity > 0).map((r) => ({ orderItemId: r.orderItemId, quantity: r.quantity }));
        if (!lines.length) throw new UnprocessableEntityException('Nothing is reserved for this order in that warehouse');
        if (new Set(lines.map((l) => l.orderItemId)).size !== lines.length) {
          throw new BadRequestException('Each item may appear only once per shipment');
        }

        const items = lines.map((line) => {
          const item = order.items.find((i) => i.id === line.orderItemId);
          if (!item) throw new BadRequestException('Item does not belong to this order');
          if (line.quantity > item.quantity - item.shippedQuantity) {
            throw new UnprocessableEntityException(`${item.productName}: only ${item.quantity - item.shippedQuantity} unit(s) left to ship`);
          }
          return { item, quantity: line.quantity };
        });
        const touched = await this.stock.commitItems(
          tx,
          orderId,
          warehouseId,
          items.map(({ item, quantity }) => ({ orderItemId: item.id, quantity, label: item.productName })),
          order.number,
          actor,
        );

        const variants = await tx.productVariant.findMany({
          where: { id: { in: items.map(({ item }) => item.variantId).filter((id): id is string => Boolean(id)) } },
          select: { id: true, weightGrams: true, product: { select: { weightGrams: true } } },
        });
        const weightGrams =
          input.weightGrams ??
          Math.max(
            100,
            items.reduce((sum, { item, quantity }) => {
              const v = variants.find((x) => x.id === item.variantId);
              return sum + (v?.weightGrams ?? v?.product.weightGrams ?? 500) * quantity;
            }, 0),
          );
        const address = order.shippingAddress as { pincode?: string };
        const rules = serviceabilityFor(address.pincode ?? '', await this.settings.get('shipping'));
        const service = input.service ?? (order.expressShipping ? 'EXPRESS' : 'SURFACE');
        const days = service === 'SURFACE' ? rules.estimatedDays : rules.expressDays;

        const shipment = await tx.shipment.create({
          data: {
            orderId,
            carrierId: carrier.id,
            warehouseId,
            awb: input.awb!.toUpperCase(),
            service,
            packages: input.packages ?? 1,
            weightGrams,
            cost: input.cost ?? 0,
            // Cash is collected with the first parcel.
            codAmount: order.paymentMethod === 'COD' && isFirst ? order.grandTotal : 0,
            eta: new Date(Date.now() + days * 86_400_000),
            shippedAt: new Date(),
            items: { create: items.map(({ item, quantity }) => ({ orderItemId: item.id, quantity })) },
            events: { create: { status: 'LABEL_CREATED', description: `Handed over from ${warehouseId === order.warehouseId ? 'primary warehouse' : 'warehouse'}` } },
          },
        });
        for (const { item, quantity } of items) {
          await tx.orderItem.update({ where: { id: item.id }, data: { shippedQuantity: { increment: quantity } } });
        }
        await this.syncOrderStatus(tx, orderId, `Shipped with ${carrier.name} (AWB ${shipment.awb})`, actor.name);
        let invoiceId: string | null = null;
        if (isFirst && !(await tx.invoice.findFirst({ where: { orderId, type: 'TAX_INVOICE' } }))) {
          invoiceId = (await this.invoices.issueTaxInvoice(tx, orderId)).id;
        }
        return { id: shipment.id, touched, invoiceId };
      },
      { timeout: 20_000 },
    );

    if (shipmentId.invoiceId) this.events.emit('invoice.issued', { invoiceId: shipmentId.invoiceId, orderId });
    void this.stock.alertLowStock(shipmentId.touched);
    void this.notifyShipped(shipmentId.id);
    return this.get(shipmentId.id);
  }

  /**
   * Books the parcel with Shiprocket (outside any transaction: network I/O) and
   * returns the AWB. If saving the shipment then fails, the booking is logged so
   * staff can cancel it in Shiprocket.
   */
  private async bookWithShiprocket(orderId: string, input: CreateShipmentDto, actor: Actor): Promise<string> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true, shipments: true } });
    if (!order) throw new NotFoundException('Order not found');
    const reserved = await this.stock.reservedByWarehouse(this.prisma, orderId);
    const warehouseIds = [...new Set(reserved.filter((r) => r.quantity > 0).map((r) => r.warehouseId))];
    const warehouseId = input.warehouseId ?? (warehouseIds.length === 1 ? warehouseIds[0] : undefined);
    const lines = input.items ?? reserved.filter((r) => r.warehouseId === warehouseId && r.quantity > 0).map((r) => ({ orderItemId: r.orderItemId, quantity: r.quantity }));
    if (!lines.length) throw new UnprocessableEntityException('Nothing is left to ship from that warehouse');
    const address = order.shippingAddress as { name: string; phone: string; line1: string; line2?: string | null; city: string; state: string; pincode: string };
    const items = lines.map((line) => {
      const item = order.items.find((i) => i.id === line.orderItemId);
      if (!item) throw new BadRequestException('Item does not belong to this order');
      return { name: `${item.productName} (${item.variantTitle})`.slice(0, 200), sku: item.sku, units: line.quantity, sellingPrice: Math.round(item.total / item.quantity), hsn: item.hsnCode };
    });
    const isFirst = order.shipments.every((s) => s.status === 'CANCELLED');
    const result = await this.integrations
      .run(
        'shiprocket',
        'shipment.book',
        {
          booking: {
            reference: `${order.number}-${order.shipments.length + 1}`,
            orderDate: order.placedAt.toISOString(),
            customer: { ...address, email: order.email },
            items,
            cod: order.paymentMethod === 'COD' && isFirst,
            subTotal: order.paymentMethod === 'COD' && isFirst ? order.grandTotal : items.reduce((s, i) => s + i.sellingPrice * i.units, 0),
            weightGrams: input.weightGrams ?? 500 * items.reduce((s, i) => s + i.units, 0),
          },
        },
        { trigger: 'EVENT', actorName: actor.name },
      )
      .catch((error: Error) => {
        throw new UnprocessableEntityException(`Shiprocket booking failed: ${error.message}`);
      });
    const awb = toText(result?.output['awb']);
    if (!awb) throw new UnprocessableEntityException('Shiprocket did not return an AWB');
    return awb;
  }

  /* ------------------------------ Tracking ----------------------------- */

  /** Records a courier scan (staff or carrier webhook). Idempotent for repeated final states. */
  async addEvent(shipmentId: string, input: ShipmentEventDto, actor: Actor) {
    const result = await this.prisma.$transaction(
      async (tx) => {
        const shipment = await tx.shipment.findUnique({ where: { id: shipmentId }, include: { items: true } });
        if (!shipment) throw new NotFoundException('Shipment not found');
        await lockOrder(tx, shipment.orderId);
        const current = await tx.shipment.findUniqueOrThrow({ where: { id: shipmentId } });
        if (current.status === input.status && (input.status === 'DELIVERED' || input.status === 'RTO')) {
          return { delivered: false, rto: null };
        }
        if (!canMoveShipment(current.status, input.status)) {
          throw new ConflictException(`A shipment that is ${current.status.toLowerCase().replace(/_/g, ' ')} cannot become ${input.status.toLowerCase().replace(/_/g, ' ')}`);
        }
        const occurredAt = input.occurredAt ?? new Date();
        await tx.shipmentEvent.create({
          data: {
            shipmentId,
            status: input.status,
            location: input.location ?? '',
            description: input.description ?? defaultDescription(input.status),
            occurredAt,
          },
        });
        await tx.shipment.update({
          where: { id: shipmentId },
          data: { status: input.status, deliveredAt: input.status === 'DELIVERED' ? occurredAt : undefined },
        });

        let rto: { amount: number } | null = null;
        if (input.status === 'RTO') rto = await this.handleRto(tx, shipment, actor);
        const status = await this.syncOrderStatus(tx, shipment.orderId, undefined, actor.name);
        const delivered = status.changed && status.status === 'DELIVERED' ? await this.completeDelivery(tx, shipment.orderId) : false;
        return { delivered, rto, orderId: shipment.orderId };
      },
      { timeout: 20_000 },
    );

    if (result.rto && result.rto.amount > 0 && result.orderId) {
      await this.refunds
        .create({ orderId: result.orderId, amount: result.rto.amount, reason: 'Parcel returned to origin', actor })
        .catch((error: unknown) => this.logger.error({ err: error }, 'RTO refund failed'));
    }
    if (result.delivered && result.orderId) {
      this.events.emit('order.delivered', { orderId: result.orderId });
      void this.notifyDelivered(result.orderId);
    }
    return this.get(shipmentId);
  }

  /** Recomputes the order status from its shipments; records a timeline entry when it changes. */
  private async syncOrderStatus(tx: Tx, orderId: string, label: string | undefined, actorName: string): Promise<{ status: OrderStatus; changed: boolean }> {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, shipments: true } });
    const next = deriveFulfilmentStatus(order.items, order.shipments) ?? order.status;
    if (next !== order.status) {
      await tx.order.update({
        where: { id: orderId },
        data: { status: next, deliveredAt: next === 'DELIVERED' ? new Date() : undefined },
      });
      await addOrderEvent(tx, orderId, { status: next, label: label ?? STATUS_LABELS[next], actorName });
    } else if (label) {
      await addOrderEvent(tx, orderId, { label, actorName });
    }
    return { status: next, changed: next !== order.status };
  }

  /** Delivered in full: collect COD, award points, update lifetime spend and tier. */
  private async completeDelivery(tx: Tx, orderId: string): Promise<boolean> {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    await this.payments.captureCod(tx, orderId);
    const paid = order.grandTotal - order.refundedTotal;
    const eligible = Math.max(0, paid - order.shippingTotal - order.codFee - order.giftWrapFee);
    const points = await this.loyalty.pointsForOrder(tx, order.customerId, eligible);
    if (points > 0) {
      await this.loyalty.post(tx, {
        customerId: order.customerId,
        type: 'EARN',
        points,
        reason: `Order ${order.number} delivered`,
        orderId,
      });
      await tx.order.update({ where: { id: orderId }, data: { pointsEarned: points } });
    }
    await tx.customer.update({ where: { id: order.customerId }, data: { totalSpent: { increment: Math.max(0, paid) } } });
    await this.loyalty.recalculateTier(tx, order.customerId);
    return true;
  }

  /**
   * Parcel came back undelivered: units go back on the shelf, the items count as
   * returned and (for prepaid orders) the parcel value is refunded.
   */
  private async handleRto(
    tx: Tx,
    shipment: { id: string; orderId: string; warehouseId: string; awb: string; codAmount: number; items: { orderItemId: string; quantity: number }[] },
    actor: Actor,
  ): Promise<{ amount: number }> {
    const order = await tx.order.findUniqueOrThrow({ where: { id: shipment.orderId }, include: { items: true } });
    let value = 0;
    for (const line of shipment.items) {
      const item = order.items.find((i) => i.id === line.orderItemId)!;
      if (item.variantId) {
        await this.stock.adjust(tx, {
          variantId: item.variantId,
          warehouseId: shipment.warehouseId,
          delta: line.quantity,
          type: 'RETURN',
          reference: shipment.awb,
          note: 'Returned to origin',
          actor,
        });
      }
      await tx.orderItem.update({ where: { id: item.id }, data: { returnedQuantity: { increment: line.quantity } } });
      value += Math.round((item.total * line.quantity) / item.quantity);
    }
    await addOrderEvent(tx, order.id, { label: `Parcel ${shipment.awb} returned to origin`, actorName: actor.name });
    if (order.paymentMethod === 'COD') {
      // Cash was never collected for an undelivered COD parcel.
      if (shipment.codAmount > 0) {
        await tx.payment.updateMany({
          where: { orderId: order.id, provider: 'cod', status: 'PENDING' },
          data: { status: 'FAILED', failureReason: 'Parcel returned to origin' },
        });
      }
      return { amount: 0 };
    }
    return { amount: value };
  }

  /* ------------------------------ Carriers ----------------------------- */

  carriers() {
    return this.prisma.carrier.findMany({ orderBy: [{ priority: 'asc' }, { name: 'asc' }] });
  }

  async createCarrier(data: Prisma.CarrierCreateInput) {
    return this.prisma.carrier.create({ data });
  }

  async updateCarrier(id: string, data: Prisma.CarrierUpdateInput) {
    return this.prisma.carrier.update({ where: { id }, data });
  }

  async removeCarrier(id: string) {
    const used = await this.prisma.shipment.count({ where: { carrierId: id } });
    if (used) throw new ConflictException('This carrier has shipments. Set it inactive instead.');
    await this.prisma.carrier.delete({ where: { id } });
  }

  /* ---------------------------- Notifications --------------------------- */

  private async notifyShipped(shipmentId: string) {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id: shipmentId },
      include: { carrier: true, order: { include: { customer: true } } },
    });
    if (!shipment) return;
    await this.notifications.send('order.shipped', {
      audience: 'CUSTOMER',
      recipientId: shipment.order.customerId,
      email: shipment.order.email,
      phone: shipment.order.phone,
      data: {
        name: shipment.order.customer.name,
        orderNumber: shipment.order.number,
        carrier: shipment.carrier.name,
        awb: shipment.awb,
        eta: shipment.eta?.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) ?? 'soon',
      },
    });
  }

  private async notifyDelivered(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { customer: true } });
    if (!order) return;
    await this.notifications.send('order.delivered', {
      audience: 'CUSTOMER',
      recipientId: order.customerId,
      email: order.email,
      phone: order.phone,
      data: { name: order.customer.name, orderNumber: order.number, points: order.pointsEarned, total: formatRupees(order.grandTotal) },
    });
  }
}

function defaultDescription(status: TrackingStatus): string {
  return {
    PICKED_UP: 'Picked up by courier',
    IN_TRANSIT: 'In transit',
    OUT_FOR_DELIVERY: 'Out for delivery',
    DELIVERED: 'Delivered',
    RTO: 'Returned to origin',
    EXCEPTION: 'Delivery exception',
  }[status];
}
