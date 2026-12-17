'use client';

/** Customer orders, returns and public tracking. Amounts are converted from paise to rupees. */
import { api } from '@/lib/store';
import { apiRequest, qs } from './http';
import { rupees } from './mappers';

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'PACKED'
  | 'PARTIALLY_SHIPPED'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'RETURNED';

export type PaymentStatus = 'PENDING' | 'AUTHORIZED' | 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'FAILED';

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Awaiting payment',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  PACKED: 'Packed',
  PARTIALLY_SHIPPED: 'Partly shipped',
  SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
};

export const PAYMENT_LABELS: Record<string, string> = {
  UPI: 'UPI',
  CARD: 'Card',
  NETBANKING: 'Net banking',
  WALLET: 'Wallet',
  COD: 'Cash on delivery',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Payment pending',
  AUTHORIZED: 'Authorised',
  PAID: 'Paid',
  PARTIALLY_REFUNDED: 'Partly refunded',
  REFUNDED: 'Refunded',
  FAILED: 'Payment failed',
};

export interface OrderSummary {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  grandTotal: number;
  refundedTotal: number;
  placedAt: string;
  itemCount: number;
  items: { productName: string; imageUrl: string | null; quantity: number }[];
}

interface ApiOrderSummary extends Omit<OrderSummary, 'itemCount'> {
  _count: { items: number };
}

export interface OrderAddress {
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  pincode: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  variantId: string;
  productName: string;
  brandName: string;
  variantTitle: string;
  sku: string;
  imageUrl: string | null;
  unitPrice: number;
  mrp: number;
  quantity: number;
  discount: number;
  total: number;
  shippedQuantity: number;
  returnedQuantity: number;
}

export interface Shipment {
  id: string;
  awb: string;
  carrier: string;
  trackingUrl: string | null;
  status: string;
  eta: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  items: { orderItemId: string; quantity: number }[];
  events: { status: string; location: string | null; description: string; occurredAt: string }[];
}

export interface OrderReturn {
  id: string;
  number: string;
  status: string;
  reason: string;
  resolution: string;
  refundAmount: number;
  createdAt: string;
  items: { orderItemId: string; quantity: number; amount: number }[];
}

export interface OrderDetail {
  id: string;
  number: string;
  status: OrderStatus;
  statusLabel: string;
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  placedAt: string;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  email: string;
  phone: string | null;
  subtotal: number;
  discountTotal: number;
  couponCode: string | null;
  shippingTotal: number;
  codFee: number;
  giftWrapFee: number;
  taxTotal: number;
  pointsRedeemed: number;
  pointsDiscount: number;
  pointsEarned: number;
  grandTotal: number;
  refundedTotal: number;
  shippingAddress: OrderAddress;
  giftWrap: boolean;
  expressShipping: boolean;
  customerNote: string | null;
  canCancel: boolean;
  canPay: boolean;
  items: OrderItem[];
  events: { status: string; label: string; note: string | null; createdAt: string }[];
  shipments: Shipment[];
  returns: OrderReturn[];
  refunds: { number: string; amount: number; method: string; status: string; createdAt: string; processedAt: string | null }[];
  invoices: { id: string; number: string; type: string; issuedAt: string; grandTotal: number }[];
}

const MONEY_FIELDS = [
  'subtotal',
  'discountTotal',
  'shippingTotal',
  'codFee',
  'giftWrapFee',
  'taxTotal',
  'pointsDiscount',
  'grandTotal',
  'refundedTotal',
] as const;

function toOrderDetail(order: OrderDetail): OrderDetail {
  const result = { ...order };
  for (const field of MONEY_FIELDS) result[field] = rupees(order[field]);
  result.items = order.items.map((item) => ({
    ...item,
    unitPrice: rupees(item.unitPrice),
    mrp: rupees(item.mrp),
    discount: rupees(item.discount),
    total: rupees(item.total),
  }));
  result.returns = order.returns.map((r) => ({
    ...r,
    refundAmount: rupees(r.refundAmount),
    items: r.items.map((item) => ({ ...item, amount: rupees(item.amount) })),
  }));
  result.refunds = order.refunds.map((r) => ({ ...r, amount: rupees(r.amount) }));
  result.invoices = order.invoices.map((i) => ({ ...i, grandTotal: rupees(i.grandTotal) }));
  return result;
}

export async function listOrders(page = 1, pageSize = 10) {
  const result = await api<{ data: ApiOrderSummary[]; meta: { page: number; totalPages: number; totalItems: number } }>(
    `/me/orders${qs({ page, pageSize })}`,
  );
  return {
    items: result.data.map(({ _count, ...order }) => ({
      ...order,
      grandTotal: rupees(order.grandTotal),
      refundedTotal: rupees(order.refundedTotal),
      itemCount: _count.items,
    })),
    page: result.meta.page,
    totalPages: result.meta.totalPages,
    total: result.meta.totalItems,
  };
}

export async function getOrder(number: string): Promise<OrderDetail> {
  return toOrderDetail(await api<OrderDetail>(`/me/orders/${encodeURIComponent(number)}`));
}

export async function cancelOrder(number: string, reason: string): Promise<OrderDetail> {
  return toOrderDetail(
    await api<OrderDetail>(`/me/orders/${encodeURIComponent(number)}/cancel`, { method: 'POST', body: { reason } }),
  );
}

/** Opens a GST invoice / credit note (HTML, printable) in a new tab. */
export async function openInvoice(number: string, invoiceId: string): Promise<void> {
  const target = window.open('', '_blank');
  const html = await api<string>(`/me/orders/${encodeURIComponent(number)}/invoices/${invoiceId}`, {
    headers: { Accept: 'text/html' },
  });
  if (!target) return;
  target.document.open();
  target.document.write(html);
  target.document.close();
}

/* --------------------------------- Returns -------------------------------- */

export interface ReturnRequest {
  orderNumber: string;
  items: { orderItemId: string; quantity: number }[];
  reason: string;
  resolution?: 'REFUND' | 'STORE_CREDIT';
  comment?: string;
}

export interface ReturnSummary {
  id: string;
  number: string;
  status: string;
  reason: string;
  resolution: string;
  refundAmount: number;
  createdAt: string;
  order?: { number: string };
}

export async function requestReturn(input: ReturnRequest): Promise<ReturnSummary> {
  const created = await api<ReturnSummary>('/me/returns', { method: 'POST', body: input });
  return { ...created, refundAmount: rupees(created.refundAmount) };
}

export async function listReturns(): Promise<ReturnSummary[]> {
  const result = await api<{ data: ReturnSummary[] } | ReturnSummary[]>('/me/returns?pageSize=50');
  const rows = Array.isArray(result) ? result : result.data;
  return rows.map((r) => ({ ...r, refundAmount: rupees(r.refundAmount) }));
}

export async function withdrawReturn(number: string): Promise<void> {
  await api(`/me/returns/${encodeURIComponent(number)}/withdraw`, { method: 'POST' });
}

/** Units of an order item that can still be returned. */
export function returnableQuantity(order: OrderDetail, item: OrderItem): number {
  const pending = order.returns
    .filter((r) => !['REJECTED', 'CLOSED', 'REFUNDED', 'RECEIVED'].includes(r.status))
    .flatMap((r) => r.items)
    .filter((line) => line.orderItemId === item.id)
    .reduce((sum, line) => sum + line.quantity, 0);
  return Math.max(0, item.quantity - item.returnedQuantity - pending);
}

export function returnDeadline(order: OrderDetail, windowDays: number): Date | null {
  if (order.status !== 'DELIVERED' || !order.deliveredAt || windowDays <= 0) return null;
  return new Date(new Date(order.deliveredAt).getTime() + windowDays * 86_400_000);
}

/* -------------------------------- Tracking -------------------------------- */

export interface TrackedOrder {
  number: string;
  status: OrderStatus;
  statusLabel: string;
  placedAt: string;
  events: OrderDetail['events'];
  shipments: Shipment[];
  items: { productName: string; variantTitle: string; quantity: number; imageUrl: string | null }[];
}

export async function trackOrder(number: string, email: string): Promise<TrackedOrder> {
  const { data } = await apiRequest<TrackedOrder>('/orders/track', {
    method: 'POST',
    body: { number: number.trim().toUpperCase(), email: email.trim().toLowerCase() },
  });
  return data;
}
