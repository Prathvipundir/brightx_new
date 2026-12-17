import type { Database } from './db';
import type { InventoryItem, Order } from './types';
import { dayIndex } from './utils';

/** Memoise a derived index on the identity of the source array. */
function memo<S extends object, R>(compute: (source: S) => R) {
  const cache = new WeakMap<S, R>();
  return (source: S): R => {
    let value = cache.get(source);
    if (value === undefined) {
      value = compute(source);
      cache.set(source, value);
    }
    return value;
  };
}

export const countsTowardsRevenue = (order: Order) =>
  order.status !== 'cancelled' && order.paymentStatus !== 'failed';

export interface CustomerStats {
  orders: number;
  spent: number;
  lastOrderAt: string;
  firstOrderAt: string;
  returns: number;
}

export const customerStats = memo((orders: Database['orders']) => {
  const map = new Map<string, CustomerStats>();
  for (const order of orders) {
    const entry = map.get(order.customerId) ?? {
      orders: 0,
      spent: 0,
      lastOrderAt: '',
      firstOrderAt: '',
      returns: 0,
    };
    if (countsTowardsRevenue(order)) {
      entry.orders += 1;
      entry.spent += order.total;
    }
    if (order.status === 'returned') entry.returns += 1;
    if (!entry.lastOrderAt || order.createdAt > entry.lastOrderAt)
      entry.lastOrderAt = order.createdAt;
    if (!entry.firstOrderAt || order.createdAt < entry.firstOrderAt)
      entry.firstOrderAt = order.createdAt;
    map.set(order.customerId, entry);
  }
  return map;
});

export function statsFor(db: Database, customerId: string): CustomerStats {
  return (
    customerStats(db.orders).get(customerId) ?? {
      orders: 0,
      spent: 0,
      lastOrderAt: '',
      firstOrderAt: '',
      returns: 0,
    }
  );
}

export interface StockStats {
  onHand: number;
  reserved: number;
  available: number;
  low: boolean;
  locations: number;
}

export const productStock = memo((inventory: Database['inventory']) => {
  const map = new Map<string, StockStats>();
  for (const item of inventory) {
    const entry = map.get(item.productId) ?? {
      onHand: 0,
      reserved: 0,
      available: 0,
      low: false,
      locations: 0,
    };
    entry.onHand += item.onHand;
    entry.reserved += item.reserved;
    entry.available += item.onHand - item.reserved;
    entry.locations += 1;
    if (item.onHand - item.reserved <= item.reorderPoint) entry.low = true;
    map.set(item.productId, entry);
  }
  return map;
});

export function stockFor(db: Database, productId: string): StockStats {
  return (
    productStock(db.inventory).get(productId) ?? {
      onHand: 0,
      reserved: 0,
      available: 0,
      low: true,
      locations: 0,
    }
  );
}

export function stockState(
  item: Pick<InventoryItem, 'onHand' | 'reserved' | 'reorderPoint'>,
): 'in-stock' | 'low-stock' | 'out-of-stock' {
  const available = item.onHand - item.reserved;
  if (available <= 0) return 'out-of-stock';
  if (available <= item.reorderPoint) return 'low-stock';
  return 'in-stock';
}

export const productSales = memo((orders: Database['orders']) => {
  const map = new Map<string, { units: number; revenue: number; units30: number }>();
  for (const order of orders) {
    if (!countsTowardsRevenue(order)) continue;
    const recent = dayIndex(order.createdAt) < 30;
    for (const line of order.lines) {
      const entry = map.get(line.productId) ?? { units: 0, revenue: 0, units30: 0 };
      entry.units += line.quantity;
      entry.revenue += line.price * line.quantity;
      if (recent) entry.units30 += line.quantity;
      map.set(line.productId, entry);
    }
  }
  return map;
});

export const categoryChildren = memo((categories: Database['categories']) => {
  const map = new Map<string, string[]>();
  for (const category of categories) {
    if (!category.parentId) continue;
    map.set(category.parentId, [...(map.get(category.parentId) ?? []), category.id]);
  }
  return map;
});

/** Category path label, e.g. "Women › Dresses". */
export function categoryPath(db: Database, id: string): string {
  const category = db.categories.find((item) => item.id === id);
  if (!category) return '—';
  const parent = category.parentId
    ? db.categories.find((item) => item.id === category.parentId)
    : undefined;
  return parent ? `${parent.name} › ${category.name}` : category.name;
}
