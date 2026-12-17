import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, type StockMovementType } from '@brightxstain/database';
import { SettingsService } from '../configuration/settings.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Tx = Prisma.TransactionClient;

interface LockedRow {
  id: string;
  warehouse_id: string;
  on_hand: number;
  reserved: number;
}

export interface ReserveLine {
  orderItemId: string;
  variantId: string;
  quantity: number;
  label: string;
}

export interface Actor {
  id?: string | null;
  name: string;
}

/** Greedy allocation across warehouses in priority order (pure, unit-tested). */
export function allocate(
  rows: { warehouseId: string; available: number }[],
  quantity: number,
): { warehouseId: string; quantity: number }[] | null {
  const picks: { warehouseId: string; quantity: number }[] = [];
  let remaining = quantity;
  for (const row of rows) {
    if (remaining === 0) break;
    const take = Math.min(row.available, remaining);
    if (take > 0) {
      picks.push({ warehouseId: row.warehouseId, quantity: take });
      remaining -= take;
    }
  }
  return remaining === 0 ? picks : null;
}

/**
 * All stock changes go through here. Each method runs inside the caller's
 * transaction and locks the inventory rows it touches (SELECT ... FOR UPDATE),
 * so concurrent checkouts cannot oversell. Every change is written to the
 * stock_movements ledger.
 */
@Injectable()
export class StockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Available units (on hand - reserved) per variant across active warehouses. */
  async availability(variantIds: string[], tx: Tx = this.prisma): Promise<Map<string, number>> {
    const result = new Map(variantIds.map((id) => [id, 0]));
    if (!variantIds.length) return result;
    const rows = await tx.$queryRaw<{ variant_id: string; available: number }[]>`
      SELECT i.variant_id, COALESCE(SUM(i.on_hand - i.reserved), 0)::int AS available
      FROM inventory_items i
      JOIN warehouses w ON w.id = i.warehouse_id AND w.status = 'ACTIVE' AND w.type <> 'RETURNS'
      WHERE i.variant_id IN (${Prisma.join(variantIds.map((id) => Prisma.sql`${id}::uuid`))})
      GROUP BY i.variant_id`;
    for (const row of rows) result.set(row.variant_id, row.available);
    return result;
  }

  /** Reserves stock for order lines and records which warehouse holds it. */
  async reserve(tx: Tx, orderId: string, orderNumber: string, lines: ReserveLine[]): Promise<void> {
    // Lock in a stable order (by variant id) to avoid deadlocks between concurrent checkouts.
    for (const line of [...lines].sort((a, b) => a.variantId.localeCompare(b.variantId))) {
      const rows = await tx.$queryRaw<(LockedRow & { is_default: boolean; priority: number })[]>`
        SELECT i.id, i.warehouse_id, i.on_hand, i.reserved, w.is_default, w.priority
        FROM inventory_items i
        JOIN warehouses w ON w.id = i.warehouse_id AND w.status = 'ACTIVE' AND w.type <> 'RETURNS'
        WHERE i.variant_id = ${line.variantId}::uuid
        ORDER BY w.is_default DESC, w.priority ASC, i.id
        FOR UPDATE OF i`;
      const picks = allocate(
        rows.map((row) => ({ warehouseId: row.warehouse_id, available: row.on_hand - row.reserved })),
        line.quantity,
      );
      if (!picks) {
        const available = rows.reduce((sum, row) => sum + Math.max(0, row.on_hand - row.reserved), 0);
        throw new UnprocessableEntityException(
          available > 0
            ? `Only ${available} left of ${line.label}`
            : `${line.label} is out of stock`,
        );
      }
      for (const pick of picks) {
        const row = rows.find((r) => r.warehouse_id === pick.warehouseId)!;
        await tx.inventoryItem.update({ where: { id: row.id }, data: { reserved: { increment: pick.quantity } } });
        await tx.orderAllocation.create({
          data: { orderId, orderItemId: line.orderItemId, variantId: line.variantId, warehouseId: pick.warehouseId, quantity: pick.quantity },
        });
        await tx.stockMovement.create({
          data: {
            variantId: line.variantId,
            warehouseId: pick.warehouseId,
            type: 'RESERVE',
            quantity: pick.quantity,
            reference: orderNumber,
            note: 'Reserved for order',
            actorName: 'Checkout',
          },
        });
      }
    }
  }

  /** Returns reserved stock (order cancelled before dispatch). Idempotent. */
  async release(tx: Tx, orderId: string, reference: string, actor: Actor): Promise<void> {
    const allocations = await tx.orderAllocation.findMany({ where: { orderId, state: 'RESERVED' } });
    for (const allocation of allocations) {
      const row = await this.lock(tx, allocation.variantId, allocation.warehouseId);
      await tx.inventoryItem.update({
        where: { id: row.id },
        data: { reserved: { decrement: Math.min(allocation.quantity, row.reserved) } },
      });
      await tx.orderAllocation.update({ where: { id: allocation.id }, data: { state: 'RELEASED' } });
      await this.movement(tx, allocation.variantId, allocation.warehouseId, 'RELEASE', -allocation.quantity, reference, 'Reservation released', actor);
    }
  }

  /**
   * Turns reservations into shipped stock for the given items, from one warehouse
   * (partial fulfilment): on hand and reserved both drop. Allocation rows are split
   * when only part of one ships. Returns the variant ids touched.
   */
  async commitItems(
    tx: Tx,
    orderId: string,
    warehouseId: string,
    items: { orderItemId: string; quantity: number; label: string }[],
    reference: string,
    actor: Actor,
  ): Promise<string[]> {
    const touched = new Set<string>();
    for (const item of items) {
      const allocations = await tx.orderAllocation.findMany({
        where: { orderId, orderItemId: item.orderItemId, warehouseId, state: 'RESERVED' },
        orderBy: { quantity: 'desc' },
      });
      const reserved = allocations.reduce((sum, a) => sum + a.quantity, 0);
      if (reserved < item.quantity) {
        throw new UnprocessableEntityException(
          `${item.label}: only ${reserved} unit(s) are reserved in this warehouse`,
        );
      }
      let remaining = item.quantity;
      for (const allocation of allocations) {
        if (remaining === 0) break;
        const take = Math.min(remaining, allocation.quantity);
        if (take < allocation.quantity) {
          // Split: the shipped part is committed, the rest stays reserved.
          await tx.orderAllocation.update({ where: { id: allocation.id }, data: { quantity: allocation.quantity - take } });
          await tx.orderAllocation.create({
            data: { ...allocation, id: undefined, quantity: take, state: 'COMMITTED' },
          });
        } else {
          await tx.orderAllocation.update({ where: { id: allocation.id }, data: { state: 'COMMITTED' } });
        }
        const row = await this.lock(tx, allocation.variantId, warehouseId);
        await tx.inventoryItem.update({
          where: { id: row.id },
          data: { onHand: { decrement: take }, reserved: { decrement: Math.min(take, row.reserved) } },
        });
        await this.movement(tx, allocation.variantId, warehouseId, 'SALE', -take, reference, 'Shipped', actor);
        touched.add(allocation.variantId);
        remaining -= take;
      }
    }
    return [...touched];
  }

  /** Warehouses holding reservations for an order, with reserved units per order item. */
  async reservedByWarehouse(tx: Tx, orderId: string) {
    const rows = await tx.orderAllocation.groupBy({
      by: ['warehouseId', 'orderItemId'],
      where: { orderId, state: 'RESERVED' },
      _sum: { quantity: true },
    });
    return rows.map((row) => ({ warehouseId: row.warehouseId, orderItemId: row.orderItemId, quantity: row._sum.quantity ?? 0 }));
  }

  /**
   * Changes on-hand stock (receipt, adjustment, return, transfer). Creates the
   * inventory row if needed. Refuses to drop below zero or below what is reserved.
   */
  async adjust(
    tx: Tx,
    input: {
      variantId: string;
      warehouseId: string;
      delta: number;
      type: Extract<StockMovementType, 'RECEIPT' | 'ADJUSTMENT' | 'RETURN' | 'TRANSFER_IN' | 'TRANSFER_OUT'>;
      reference?: string;
      note?: string;
      actor: Actor;
    },
  ) {
    if (!Number.isInteger(input.delta) || input.delta === 0) {
      throw new BadRequestException('quantity must be a non-zero whole number');
    }
    await tx.inventoryItem.upsert({
      where: { variantId_warehouseId: { variantId: input.variantId, warehouseId: input.warehouseId } },
      update: {},
      create: { variantId: input.variantId, warehouseId: input.warehouseId },
    });
    const row = await this.lock(tx, input.variantId, input.warehouseId);
    const onHand = row.on_hand + input.delta;
    if (onHand < 0) throw new UnprocessableEntityException(`Only ${row.on_hand} units on hand`);
    if (onHand < row.reserved) {
      throw new UnprocessableEntityException(`${row.reserved} units are reserved for open orders`);
    }
    const item = await tx.inventoryItem.update({ where: { id: row.id }, data: { onHand } });
    await this.movement(tx, input.variantId, input.warehouseId, input.type, input.delta, input.reference, input.note, input.actor);
    return item;
  }

  /** Sends a staff alert for variants at or below their reorder point. Call after commit. */
  async alertLowStock(variantIds: string[]): Promise<void> {
    if (!variantIds.length || !(await this.settings.get('notifications')).lowStockAlerts) return;
    const rows = await this.prisma.$queryRaw<{ sku: string; title: string; name: string; available: number }[]>`
      SELECT v.sku, v.title, p.name, SUM(i.on_hand - i.reserved)::int AS available
      FROM inventory_items i
      JOIN product_variants v ON v.id = i.variant_id
      JOIN products p ON p.id = v.product_id
      WHERE i.variant_id IN (${Prisma.join(variantIds.map((id) => Prisma.sql`${id}::uuid`))})
      GROUP BY v.sku, v.title, p.name, i.variant_id
      HAVING SUM(i.on_hand - i.reserved) <= MAX(i.reorder_point)`;
    for (const row of rows) {
      await this.notifications.notifyStaff({
        event: 'inventory.low-stock',
        title: row.available <= 0 ? `Out of stock: ${row.name}` : `Low stock: ${row.name}`,
        body: `${row.title} (${row.sku}) has ${row.available} available.`,
        href: `/inventory?q=${encodeURIComponent(row.sku)}`,
      });
    }
  }

  private async lock(tx: Tx, variantId: string, warehouseId: string): Promise<LockedRow> {
    const [row] = await tx.$queryRaw<LockedRow[]>`
      SELECT id, warehouse_id, on_hand, reserved FROM inventory_items
      WHERE variant_id = ${variantId}::uuid AND warehouse_id = ${warehouseId}::uuid
      FOR UPDATE`;
    if (!row) throw new UnprocessableEntityException('No stock record for this item in that warehouse');
    return row;
  }

  private movement(
    tx: Tx,
    variantId: string,
    warehouseId: string,
    type: StockMovementType,
    quantity: number,
    reference: string | undefined,
    note: string | undefined,
    actor: Actor,
  ) {
    return tx.stockMovement.create({
      data: { variantId, warehouseId, type, quantity, reference, note, actorId: actor.id ?? null, actorName: actor.name },
    });
  }
}
