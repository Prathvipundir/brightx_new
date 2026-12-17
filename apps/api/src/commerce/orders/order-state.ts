import type { OrderStatus } from '@brightxstain/database';

/**
 * Order lifecycle (pure, unit-tested).
 *
 *   PENDING ─► CONFIRMED ─► PROCESSING ─► PACKED ─► PARTIALLY_SHIPPED ─► SHIPPED ─► OUT_FOR_DELIVERY ─► DELIVERED ─► RETURNED
 *      │            │             │           │
 *      └────────────┴─────────────┴───────────┴──► CANCELLED
 *
 * PENDING: awaiting online payment (stock reserved). COD orders start CONFIRMED.
 * Shipping states are driven by shipments; RETURNED by returns or RTO.
 */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'PACKED', 'PARTIALLY_SHIPPED', 'SHIPPED', 'CANCELLED'],
  PROCESSING: ['PACKED', 'PARTIALLY_SHIPPED', 'SHIPPED', 'CANCELLED'],
  PACKED: ['PROCESSING', 'PARTIALLY_SHIPPED', 'SHIPPED', 'CANCELLED'],
  PARTIALLY_SHIPPED: ['SHIPPED', 'OUT_FOR_DELIVERY', 'RETURNED'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED'],
  OUT_FOR_DELIVERY: ['SHIPPED', 'DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Statuses staff may set by hand; the rest follow payments, shipments and returns. */
export const MANUAL_STATUSES: readonly OrderStatus[] = ['PROCESSING', 'PACKED'];

/** Customers may cancel until the order is packed. */
export const CUSTOMER_CANCELLABLE: readonly OrderStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING'];
/** Staff may cancel until the first shipment leaves. */
export const STAFF_CANCELLABLE: readonly OrderStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED'];
/** Orders that can be shipped. */
export const SHIPPABLE: readonly OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'PACKED', 'PARTIALLY_SHIPPED'];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Order placed, awaiting payment',
  CONFIRMED: 'Order confirmed',
  PROCESSING: 'Being prepared',
  PACKED: 'Packed',
  PARTIALLY_SHIPPED: 'Partially shipped',
  SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
};
