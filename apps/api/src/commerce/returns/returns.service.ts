import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma, ReturnStatus } from '@brightxstain/database';
import { paginate, skipTake } from '../../common/dto/pagination.dto.js';
import { dateRange, parseSort, searchAny, toList } from '../../common/utils/query.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { StockService } from '../../inventory/stock.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { nextReturnNumber } from '../numbering.js';
import { addOrderEvent, lockOrder } from '../orders/order-events.js';
import { RefundsService } from '../refunds/refunds.service.js';
import type { CreateReturnDto, ReceiveReturnDto, ReturnQueryDto } from './returns.dto.js';

interface Actor {
  id?: string | null;
  name: string;
}

const OPEN: ReturnStatus[] = ['REQUESTED', 'APPROVED', 'IN_TRANSIT', 'RECEIVED'];

const RETURN_FLOW: Record<ReturnStatus, readonly ReturnStatus[]> = {
  REQUESTED: ['APPROVED', 'REJECTED'],
  APPROVED: ['IN_TRANSIT', 'RECEIVED', 'REJECTED'],
  IN_TRANSIT: ['RECEIVED'],
  RECEIVED: ['REFUNDED', 'CLOSED'],
  REFUNDED: ['CLOSED'],
  REJECTED: [],
  CLOSED: [],
};

export function canMoveReturn(from: ReturnStatus, to: ReturnStatus): boolean {
  return RETURN_FLOW[from].includes(to);
}

/** Paid amount for `quantity` units of a line (pure). */
export function returnLineAmount(item: { total: number; quantity: number }, quantity: number): number {
  return Math.round((item.total * quantity) / item.quantity);
}

/** Days left in the return window, or a negative number once it has closed (pure). */
export function returnWindowLeft(deliveredAt: Date, windowDays: number, now: Date = new Date()): number {
  return Math.ceil((deliveredAt.getTime() + windowDays * 86_400_000 - now.getTime()) / 86_400_000);
}

const DETAIL_INCLUDE = {
  order: { select: { id: true, number: true, email: true, paymentMethod: true, deliveredAt: true } },
  customer: { select: { id: true, name: true, email: true } },
  items: { include: { orderItem: { select: { productName: true, variantTitle: true, sku: true, imageUrl: true, quantity: true, unitPrice: true } } } },
  refunds: { select: { id: true, number: true, amount: true, status: true, method: true, createdAt: true } },
} satisfies Prisma.ReturnRequestInclude;

@Injectable()
export class ReturnsService {
  private readonly logger = new Logger(ReturnsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly refunds: RefundsService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  /* ------------------------------ Customer ------------------------------ */

  async create(customerId: string, input: CreateReturnDto) {
    const { returnWindowDays } = await this.settings.get('returns');
    const id = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({ where: { number: input.orderNumber.toUpperCase(), customerId } });
      if (!order) throw new NotFoundException('Order not found');
      await lockOrder(tx, order.id);
      if (order.status !== 'DELIVERED' || !order.deliveredAt) {
        throw new ConflictException('Returns can be requested once the order is delivered');
      }
      if (returnWindowLeft(order.deliveredAt, returnWindowDays) < 0) {
        throw new ConflictException(`The ${returnWindowDays}-day return window for this order has closed`);
      }
      if (new Set(input.items.map((i) => i.orderItemId)).size !== input.items.length) {
        throw new BadRequestException('Each item may appear only once');
      }
      const items = await tx.orderItem.findMany({ where: { orderId: order.id } });
      const pending = await tx.returnItem.groupBy({
        by: ['orderItemId'],
        where: { return: { orderId: order.id, status: { in: OPEN } } },
        _sum: { quantity: true },
      });
      const lines = input.items.map((line) => {
        const item = items.find((i) => i.id === line.orderItemId);
        if (!item) throw new BadRequestException('Item does not belong to this order');
        const inProgress = pending.find((p) => p.orderItemId === item.id)?._sum.quantity ?? 0;
        const returnable = item.shippedQuantity - item.returnedQuantity - inProgress;
        if (line.quantity > returnable) {
          throw new UnprocessableEntityException(
            returnable > 0 ? `${item.productName}: you can return up to ${returnable}` : `${item.productName} is already being returned`,
          );
        }
        return { orderItemId: item.id, quantity: line.quantity, amount: returnLineAmount(item, line.quantity) };
      });
      const created = await tx.returnRequest.create({
        data: {
          number: await nextReturnNumber(tx),
          orderId: order.id,
          customerId,
          reason: input.reason,
          resolution: input.resolution ?? 'REFUND',
          customerComment: input.comment ?? null,
          refundAmount: lines.reduce((sum, l) => sum + l.amount, 0),
          items: { create: lines },
        },
      });
      await addOrderEvent(tx, order.id, { label: `Return ${created.number} requested`, note: input.reason, actorName: 'Customer' });
      return created.id;
    });
    const created = await this.get(id);
    void this.notifications.notifyStaff({
      event: 'return.requested',
      title: `Return requested: ${created.number}`,
      body: `${created.customer.name} · order ${created.order.number} · ${created.reason}`,
      href: `/returns/${created.id}`,
    });
    void this.notify(id);
    return created;
  }

  async customerList(customerId: string, query: ReturnQueryDto) {
    const where: Prisma.ReturnRequestWhereInput = { customerId };
    const [rows, total] = await Promise.all([
      this.prisma.returnRequest.findMany({ where, include: DETAIL_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...skipTake(query) }),
      this.prisma.returnRequest.count({ where }),
    ]);
    return paginate(rows.map(withoutStaffFields), total, query);
  }

  async customerDetail(customerId: string, number: string) {
    const ret = await this.prisma.returnRequest.findFirst({ where: { number: number.toUpperCase(), customerId }, include: DETAIL_INCLUDE });
    if (!ret) throw new NotFoundException('Return not found');
    return withoutStaffFields(ret);
  }

  /** Customer withdraws a return that has not been received yet. */
  async withdraw(customerId: string, number: string) {
    const ret = await this.prisma.returnRequest.findFirst({ where: { number: number.toUpperCase(), customerId } });
    if (!ret) throw new NotFoundException('Return not found');
    if (!['REQUESTED', 'APPROVED'].includes(ret.status)) throw new ConflictException('This return can no longer be withdrawn');
    await this.prisma.$transaction(async (tx) => {
      await tx.returnRequest.update({ where: { id: ret.id }, data: { status: 'CLOSED', closedAt: new Date(), staffNote: 'Withdrawn by customer' } });
      await addOrderEvent(tx, ret.orderId, { label: `Return ${ret.number} withdrawn`, actorName: 'Customer' });
    });
    return this.customerDetail(customerId, number);
  }

  /* -------------------------------- Staff ------------------------------- */

  async list(query: ReturnQueryDto) {
    const where: Prisma.ReturnRequestWhereInput = {
      status: toList(query.status) ? { in: toList(query.status) as ReturnStatus[] } : undefined,
      createdAt: dateRange(query.from, query.to),
      ...searchAny(query.q, ['number', 'order.number', 'customer.name', 'customer.email']),
    };
    const [rows, total] = await Promise.all([
      this.prisma.returnRequest.findMany({
        where,
        include: DETAIL_INCLUDE,
        orderBy: parseSort(query.sort, ['createdAt', 'status', 'refundAmount']),
        ...skipTake(query),
      }),
      this.prisma.returnRequest.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async get(id: string) {
    const ret = await this.prisma.returnRequest.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!ret) throw new NotFoundException('Return not found');
    return ret;
  }

  approve(id: string, note: string | undefined, actor: Actor) {
    return this.move(id, 'APPROVED', actor, { approvedAt: new Date(), staffNote: note }, 'approved');
  }

  reject(id: string, reason: string, actor: Actor) {
    return this.move(id, 'REJECTED', actor, { rejectionReason: reason, closedAt: new Date() }, 'rejected');
  }

  inTransit(id: string, note: string | undefined, actor: Actor) {
    return this.move(id, 'IN_TRANSIT', actor, { staffNote: note }, 'on its way back');
  }

  close(id: string, note: string | undefined, actor: Actor) {
    return this.move(id, 'CLOSED', actor, { closedAt: new Date(), staffNote: note }, 'closed');
  }

  /**
   * Goods arrived back: restock (resellable → sellable warehouse, damaged →
   * returns warehouse, which is never sold from), mark the units returned and,
   * by default, refund straight away.
   */
  async receive(id: string, input: ReceiveReturnDto, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const ret = await tx.returnRequest.findUnique({ where: { id }, include: { items: { include: { orderItem: true } } } });
      if (!ret) throw new NotFoundException('Return not found');
      await lockOrder(tx, ret.orderId);
      const current = await tx.returnRequest.findUniqueOrThrow({ where: { id } });
      if (!canMoveReturn(current.status, 'RECEIVED')) throw new ConflictException(`A ${current.status.toLowerCase()} return cannot be received`);

      const warehouse = input.warehouseId
        ? await tx.warehouse.findUnique({ where: { id: input.warehouseId } })
        : input.condition === 'RESELLABLE'
          ? await tx.warehouse.findFirst({ where: { isDefault: true, status: 'ACTIVE' } })
          : ((await tx.warehouse.findFirst({ where: { type: 'RETURNS', status: 'ACTIVE' } })) ??
            (await tx.warehouse.findFirst({ where: { isDefault: true } })));
      if (!warehouse) throw new UnprocessableEntityException('No warehouse available to receive this return');

      for (const line of ret.items) {
        if (line.orderItem.variantId) {
          await this.stock.adjust(tx, {
            variantId: line.orderItem.variantId,
            warehouseId: warehouse.id,
            delta: line.quantity,
            type: 'RETURN',
            reference: ret.number,
            note: input.condition === 'RESELLABLE' ? 'Customer return (resellable)' : 'Customer return (damaged)',
            actor,
          });
        }
        await tx.orderItem.update({ where: { id: line.orderItemId }, data: { returnedQuantity: { increment: line.quantity } } });
      }
      await tx.returnRequest.update({
        where: { id },
        data: { status: 'RECEIVED', receivedAt: new Date(), condition: input.condition, staffNote: input.note ?? current.staffNote },
      });
      const items = await tx.orderItem.findMany({ where: { orderId: ret.orderId } });
      const allReturned = items.every((i) => i.returnedQuantity >= i.quantity);
      if (allReturned) {
        await tx.order.update({ where: { id: ret.orderId }, data: { status: 'RETURNED' } });
        await addOrderEvent(tx, ret.orderId, { status: 'RETURNED', label: 'Order returned', actorName: actor.name });
      }
      await addOrderEvent(tx, ret.orderId, { label: `Return ${ret.number} received at ${warehouse.code}`, actorName: actor.name });
    });
    void this.notify(id);
    if (input.refund !== false) return this.refund(id, actor);
    return this.get(id);
  }

  /** Refunds a received return (to the original method, or as store credit). */
  async refund(id: string, actor: Actor) {
    const ret = await this.get(id);
    if (ret.status !== 'RECEIVED') throw new ConflictException('Only received returns can be refunded');
    if (ret.refunds.some((r) => r.status !== 'FAILED')) throw new ConflictException('This return already has a refund');
    try {
      await this.refunds.create({
        orderId: ret.orderId,
        amount: ret.refundAmount,
        reason: `Return ${ret.number}: ${ret.reason}`,
        method: ret.resolution === 'STORE_CREDIT' ? 'STORE_CREDIT' : undefined,
        returnId: ret.id,
        actor,
      });
    } catch (error) {
      this.logger.error({ err: error, ret: ret.number }, 'Return refund failed');
      throw error;
    }
    void this.notify(id);
    return this.get(id);
  }

  private async move(id: string, to: ReturnStatus, actor: Actor, data: Prisma.ReturnRequestUpdateInput, verb: string) {
    await this.prisma.$transaction(async (tx) => {
      const ret = await tx.returnRequest.findUnique({ where: { id } });
      if (!ret) throw new NotFoundException('Return not found');
      if (!canMoveReturn(ret.status, to)) throw new ConflictException(`A ${ret.status.toLowerCase()} return cannot be ${verb}`);
      await tx.returnRequest.update({ where: { id }, data: { ...data, status: to } });
      await addOrderEvent(tx, ret.orderId, { label: `Return ${ret.number} ${verb}`, actorName: actor.name });
    });
    void this.notify(id);
    return this.get(id);
  }

  private async notify(id: string) {
    const ret = await this.prisma.returnRequest.findUnique({ where: { id }, include: { customer: true, order: true } });
    if (!ret) return;
    await this.notifications.send('return.updated', {
      audience: 'CUSTOMER',
      recipientId: ret.customerId,
      email: ret.customer.email,
      phone: ret.customer.phone,
      data: { name: ret.customer.name, returnNumber: ret.number, orderNumber: ret.order.number, status: ret.status.toLowerCase().replace(/_/g, ' ') },
    });
  }
}

function withoutStaffFields<T extends { staffNote: string | null }>(ret: T): Omit<T, 'staffNote'> {
  const { staffNote: _note, ...rest } = ret;
  return rest;
}
