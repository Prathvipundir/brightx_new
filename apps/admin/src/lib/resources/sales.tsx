import {
  Ban,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  PackageCheck,
  PackageOpen,
  PlayCircle,
  RotateCcw,
  ShoppingBag,
  Truck,
  Undo2,
  XCircle,
} from 'lucide-react';
import { MiniTable } from '@/components/data/mini-table';
import { Badge, StatusBadge } from '@/components/ui/display';
import type {
  Order,
  OrderStatus,
  Payment,
  ReturnRequest,
  Shipment,
  ShipmentStatus,
} from '../types';
import {
  formatDate,
  formatMoney,
  formatNumber,
  sum,
  timeAgo,
} from '../utils';
import {
  dateCol,
  dateFilter,
  field,
  labelled,
  mono,
  muted,
  numberCol,
  opts,
  refOptions,
  RefLink,
  statusCol,
  statusFilter,
  textCol,
} from './helpers';
import type { ActionCtx, Ctx, ResourceConfig } from './types';

export const PAYMENT_METHODS = {
  upi: 'UPI',
  card: 'Card',
  netbanking: 'Net banking',
  cod: 'Cash on delivery',
  wallet: 'Wallet',
} as const;
export const CHANNELS = {
  web: 'Website',
  app: 'Mobile app',
  pos: 'Store (POS)',
  marketplace: 'Marketplace',
} as const;

const customerName = (ctx: Ctx, id: string) => ctx.get('customers', id)?.name ?? 'Guest';
const orderNumber = (ctx: Ctx, id: string) => ctx.get('orders', id)?.number ?? id.slice(0, 8);

/** Statuses staff may cancel from (until the first shipment leaves). */
const OPEN: OrderStatus[] = ['pending', 'confirmed', 'processing', 'packed'];
const SHIPPABLE: OrderStatus[] = ['confirmed', 'processing', 'packed', 'partially-shipped'];

const refundedSoFar = (order: Order) => order.refunded;

/** Moves orders to PROCESSING or PACKED (the only statuses staff set by hand). */
async function setStatus(ctx: ActionCtx, orders: Order[], status: 'PROCESSING' | 'PACKED') {
  for (const order of orders)
    await ctx.api(`/orders/${order.id}/status`, { method: 'PATCH', body: { status } });
  await ctx.refresh('orders', 'audit-logs');
}

export const ordersResource: ResourceConfig<Order> = {
  key: 'orders',
  module: 'orders',
  singular: 'order',
  plural: 'Orders',
  description: 'Every order placed on the store, from payment to delivery.',
  icon: ShoppingBag,
  idPrefix: 'BX',
  title: (row) => `Order ${row.number}`,
  subtitle: (row) =>
    `${row.customerName || 'Guest'} · ${formatDate(row.createdAt, true)} · ${CHANNELS[row.channel] ?? row.channel}`,
  status: (row) => row.status,
  searchText: (row) =>
    `${row.number} ${row.customerName} ${row.email} ${row.lines.map((l) => `${l.name} ${l.sku}`).join(' ')} ${row.couponCode}`,
  defaultSort: { id: 'createdAt', desc: true },
  columns: [
    {
      id: 'number',
      header: 'Order',
      pinned: true,
      sortValue: (row) => row.number,
      cell: (row) => <span className="text-fg font-medium whitespace-nowrap">{row.number}</span>,
    },
    dateCol('createdAt', 'Date', { time: true }),
    {
      id: 'customer',
      header: 'Customer',
      sortValue: (row) => row.customerName.toLowerCase(),
      csv: (row) => row.customerName,
      cell: (row) => (
        <div className="min-w-0">
          {row.customerId ? (
            <RefLink href={`/customers/${row.customerId}`}>{row.customerName || 'Customer'}</RefLink>
          ) : (
            <span>{row.customerName || 'Guest'}</span>
          )}
          <p className="text-fg-3 truncate text-xs">{row.shippingAddress.city}</p>
        </div>
      ),
    },
    numberCol('items', 'Items', (row) => sum(row.lines, (l) => l.quantity) || row.itemCount),
    {
      id: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (row) => row.total,
      cell: (row) => <span className="tabular font-medium">{formatMoney(row.total)}</span>,
    },
    statusCol<Order>('paymentStatus', 'Payment'),
    statusCol<Order>('status', 'Fulfilment'),
    textCol('paymentMethod', 'Method', (row) => PAYMENT_METHODS[row.paymentMethod], {
      defaultHidden: true,
    }),
    textCol('channel', 'Channel', (row) => CHANNELS[row.channel], { defaultHidden: true }),
    textCol(
      'warehouse',
      'Ships from',
      (row, ctx) => ctx.get('warehouses', row.warehouseId)?.code ?? '',
      { defaultHidden: true },
    ),
    textCol('couponCode', 'Coupon', undefined, { defaultHidden: true, mono: true }),
  ],
  filters: [
    statusFilter(
      [
        'pending',
        'confirmed',
        'processing',
        'packed',
        'partially-shipped',
        'shipped',
        'out-for-delivery',
        'delivered',
        'cancelled',
        'returned',
      ],
      'status',
      'Fulfilment',
    ),
    statusFilter(
      ['pending', 'authorized', 'paid', 'partially-refunded', 'refunded', 'failed'],
      'paymentStatus',
      'Payment',
    ),
    {
      id: 'paymentMethod',
      label: 'Method',
      type: 'multi',
      options: labelled(PAYMENT_METHODS),
      value: (row) => row.paymentMethod,
    },
    {
      id: 'warehouse',
      label: 'Ships from',
      type: 'multi',
      options: refOptions('warehouses', (w) => w.name),
      value: (row) => row.warehouseId,
    },
    { id: 'total', label: 'Order total', type: 'range', prefix: '₹', value: (row) => row.total },
    {
      id: 'coupon',
      label: 'Used a coupon',
      type: 'boolean',
      value: (row) => Boolean(row.couponCode),
    },
    dateFilter('createdAt', 'Order date'),
  ],
  stats: (rows) => [
    {
      label: 'Orders',
      value: formatNumber(rows.length),
      hint: `${formatMoney(
        sum(
          rows.filter((o) => o.status !== 'cancelled'),
          (o) => o.total,
        ),
      )} gross`,
    },
    {
      label: 'To fulfil',
      value: formatNumber(
        rows.filter((o) => ['confirmed', 'processing', 'packed'].includes(o.status)).length,
      ),
      tone: 'info',
      filter: { status: 'confirmed,processing,packed' },
    },
    {
      label: 'Awaiting payment',
      value: formatNumber(rows.filter((o) => o.status === 'pending').length),
      tone: 'warning',
      filter: { status: 'pending' },
    },
    {
      label: 'Payment failed',
      value: formatNumber(rows.filter((o) => o.paymentStatus === 'failed').length),
      tone: 'danger',
      filter: { paymentStatus: 'failed' },
    },
  ],
  // Orders are placed by customers at checkout; staff can only tag them here.
  form: [
    {
      title: 'Organisation',
      fields: [field('tags', 'Tags', 'tags', { span: 'full', hint: 'e.g. gift, priority, bulk' })],
    },
  ],
  canCreate: false,
  canDelete: false,
  actions: [
    {
      id: 'process',
      label: 'Send to warehouse',
      icon: PlayCircle,
      primary: true,
      bulk: true,
      visible: (row) => row.status === 'confirmed',
      run: async (rows, ctx) => {
        const ready = rows.filter((r) => r.status === 'confirmed');
        await setStatus(ctx, ready, 'PROCESSING');
        ctx.toast({
          title: `${ready.length} order${ready.length === 1 ? '' : 's'} sent to the warehouse`,
        });
      },
    },
    {
      id: 'pack',
      label: 'Mark as packed',
      icon: PackageCheck,
      primary: true,
      bulk: true,
      visible: (row) => row.status === 'confirmed' || row.status === 'processing',
      run: async (rows, ctx) => {
        const ready = rows.filter((r) => r.status === 'confirmed' || r.status === 'processing');
        await setStatus(ctx, ready, 'PACKED');
        ctx.toast({ title: `${ready.length} order${ready.length === 1 ? '' : 's'} packed` });
      },
    },
    {
      id: 'ship',
      label: 'Create shipment',
      icon: Truck,
      primary: true,
      visible: (row) =>
        SHIPPABLE.includes(row.status) &&
        (row.paymentMethod === 'cod' || ['paid', 'partially-refunded'].includes(row.paymentStatus)),
      form: {
        title: (rows) => `Ship order ${rows[0]!.number}`,
        description: (rows, ctx) =>
          `To ${rows[0]!.shippingAddress.city} ${rows[0]!.shippingAddress.pincode}${
            ctx.get('warehouses', rows[0]!.warehouseId)
              ? ` from ${ctx.get('warehouses', rows[0]!.warehouseId)!.name}`
              : ''
          }. Book the pickup with the carrier first, then enter the AWB it issued.`,
        fields: [
          field('carrierId', 'Carrier', 'select', {
            required: true,
            span: 'full',
            options: refOptions(
              'shipping-carriers',
              (c) => c.name,
              (c) => c.status === 'enabled',
            ),
          }),
          field('awb', 'AWB / tracking number', 'text', { required: true, span: 'full' }),
          field('service', 'Service', 'select', {
            options: labelled({ surface: 'Surface', express: 'Express', 'same-day': 'Same day' }),
          }),
          field('packages', 'Packages', 'number', { min: 1, required: true }),
          field('weight', 'Weight', 'number', { suffix: 'g', min: 1, required: true }),
        ],
        initial: (rows, ctx) => ({
          carrierId:
            ctx.db['shipping-carriers']
              .filter((c) => c.status === 'enabled')
              .sort((a, b) => a.priority - b.priority)[0]?.id ?? '',
          awb: '',
          service: 'surface',
          packages: 1,
          weight:
            sum(
              rows[0]!.lines,
              (l) => (ctx.get('products', l.productId)?.weight || 500) * l.quantity,
            ) || 500,
        }),
        submitLabel: 'Create shipment',
      },
      run: async ([row], ctx, values) => {
        const shipment = await createShipment(ctx, row!, values);
        ctx.toast({
          title: 'Shipment created',
          description: `AWB ${shipment.awb} with ${ctx.get('shipping-carriers', shipment.carrierId)?.name ?? 'the carrier'}.`,
        });
      },
    },
    {
      id: 'deliver',
      label: 'Mark as delivered',
      icon: CheckCircle2,
      visible: (row) => row.status === 'shipped' || row.status === 'out-for-delivery',
      confirm: {
        title: 'Mark as delivered?',
        description:
          'Use when the carrier confirmed delivery outside the tracking feed. Every open shipment on the order is marked delivered.',
      },
      run: async ([row], ctx) => {
        const open = ctx.db.shipments.filter(
          (s) => s.orderId === row!.id && !['delivered', 'rto', 'cancelled'].includes(s.status),
        );
        for (const shipment of open)
          await ctx.api(`/shipments/${shipment.id}/events`, {
            method: 'POST',
            body: { status: 'DELIVERED', location: row!.shippingAddress.city, description: 'Marked delivered by staff' },
          });
        await ctx.refresh('orders', 'shipments', 'payments');
        ctx.toast({ title: `${row!.number} delivered` });
      },
    },
    {
      id: 'note',
      label: 'Add note',
      icon: ClipboardCheck,
      form: {
        title: (rows) => `Note on ${rows[0]!.number}`,
        description: 'Visible to staff only.',
        fields: [field('note', 'Note', 'textarea', { required: true, span: 'full', rows: 4 })],
        submitLabel: 'Save note',
      },
      run: async ([row], ctx, values) => {
        await ctx.api(`/orders/${row!.id}/notes`, { method: 'POST', body: { note: String(values.note) } });
        await ctx.reload('orders', row!.id);
        ctx.toast({ title: 'Note added' });
      },
    },
    {
      id: 'cancel',
      label: 'Cancel order',
      icon: Ban,
      tone: 'danger',
      visible: (row) => OPEN.includes(row.status),
      form: {
        title: (rows) => `Cancel order ${rows[0]!.number}?`,
        description: (rows) =>
          ['paid', 'partially-refunded'].includes(rows[0]!.paymentStatus)
            ? `The customer paid ${formatMoney(rows[0]!.total)}. What’s left is refunded to the original payment method, reserved stock is released and the customer is emailed.`
            : 'No payment was captured, so nothing needs refunding. Reserved stock is released and the customer is emailed.',
        fields: [
          field('reason', 'Reason', 'select', {
            required: true,
            span: 'full',
            options: opts(
              'Customer request',
              'Out of stock',
              'Suspected fraud',
              'Payment not completed',
              'Address not serviceable',
            ),
          }),
        ],
        initial: () => ({ reason: 'Customer request' }),
        submitLabel: 'Cancel order',
      },
      run: async ([row], ctx, values) => {
        await ctx.api(`/orders/${row!.id}/cancel`, {
          method: 'POST',
          body: { reason: String(values.reason) },
        });
        await ctx.refresh('orders', 'payments', 'inventory');
        ctx.toast({ title: `${row!.number} cancelled` });
      },
    },
    {
      id: 'refund',
      label: 'Issue refund',
      icon: Undo2,
      visible: (row) =>
        (row.paymentStatus === 'paid' || row.paymentStatus === 'partially-refunded') &&
        row.refunded < row.total,
      form: {
        title: (rows) => `Refund ${rows[0]!.number}`,
        description: (rows) => {
          const refunded = refundedSoFar(rows[0]!);
          return `Paid ${formatMoney(rows[0]!.total)} by ${PAYMENT_METHODS[rows[0]!.paymentMethod]}. ${refunded ? `${formatMoney(refunded)} already refunded.` : ''}`;
        },
        fields: [
          field('amount', 'Refund amount', 'currency', { required: true, min: 1 }),
          field('method', 'Refund to', 'select', {
            required: true,
            options: labelled({
              original: 'Original payment method',
              'store-credit': 'Store credit (points)',
              'bank-transfer': 'Bank transfer',
            }),
          }),
          field('reason', 'Reason', 'select', {
            required: true,
            span: 'full',
            options: opts(
              'Goodwill gesture',
              'Price adjustment',
              'Item missing',
              'Damaged item',
              'Late delivery',
            ),
          }),
        ],
        initial: (rows) => ({
          amount: rows[0]!.total - refundedSoFar(rows[0]!),
          method: rows[0]!.paymentMethod === 'cod' ? 'bank-transfer' : 'original',
          reason: 'Goodwill gesture',
        }),
        submitLabel: 'Refund',
      },
      run: async ([row], ctx, values) => {
        const already = refundedSoFar(row!);
        const amount = Number(values.amount);
        if (amount + already > row!.total) {
          ctx.toast({
            title: 'Refund too large',
            description: `At most ${formatMoney(row!.total - already)} can be refunded.`,
            tone: 'error',
          });
          return;
        }
        await ctx.api(`/orders/${row!.id}/refunds`, {
          method: 'POST',
          body: {
            amount: Math.round(amount * 100),
            reason: String(values.reason),
            method: String(values.method).toUpperCase().replace(/-/g, '_'),
          },
        });
        await ctx.refresh('orders', 'payments');
        ctx.toast({
          title: 'Refund issued',
          description: `${formatMoney(amount)} to ${row!.customerName || 'the customer'}.`,
        });
      },
    },
  ],
  detail: { component: undefined },
};

/** Creates a shipment through the API (the API moves the order to shipped and updates stock). */
export async function createShipment(
  ctx: ActionCtx,
  order: Order,
  values: Record<string, unknown>,
): Promise<{ awb: string; carrierId: string }> {
  await ctx.api(`/orders/${order.id}/shipments`, {
    method: 'POST',
    body: {
      carrierId: String(values.carrierId),
      awb: String(values.awb ?? '').trim() || undefined,
      service: String(values.service ?? 'surface').toUpperCase().replace(/-/g, '_'),
      packages: Number(values.packages ?? 1),
      weightGrams: Math.round(Number(values.weight ?? 0)) || undefined,
      ...(order.warehouseId ? { warehouseId: order.warehouseId } : {}),
    },
  });
  await ctx.refresh('orders', 'shipments', 'inventory');
  return { awb: String(values.awb ?? ''), carrierId: String(values.carrierId) };
}

/* -------------------------------------------------------------------------- */

const REFUND_METHODS: Record<string, string> = {
  original: 'Original method',
  'store-credit': 'Store credit',
  'bank-transfer': 'Bank transfer',
};
const methodLabel = (method: string) =>
  PAYMENT_METHODS[method as keyof typeof PAYMENT_METHODS] ?? REFUND_METHODS[method] ?? method;

export const paymentsResource: ResourceConfig<Payment> = {
  key: 'payments',
  module: 'payments',
  singular: 'transaction',
  plural: 'Payments',
  description: 'Payments taken at checkout and the refunds issued against them.',
  icon: CreditCard,
  idPrefix: 'PAY',
  title: (row) =>
    row.type === 'refund' ? `Refund ${row.gatewayId}` : `Payment for ${row.orderNumber}`,
  subtitle: (row) =>
    `${formatMoney(row.amount)} · ${row.type === 'refund' ? REFUND_METHODS[row.method] ?? row.method : row.gatewayId} · ${formatDate(row.createdAt, true)}`,
  status: (row) => row.status,
  searchText: (row, ctx) =>
    `${row.reference} ${row.orderNumber} ${row.gatewayId} ${customerName(ctx, ctx.get('orders', row.orderId)?.customerId ?? '')}`,
  defaultSort: { id: 'createdAt', desc: true },
  canCreate: false,
  canEdit: false,
  canDelete: false,
  columns: [
    {
      id: 'reference',
      header: 'Transaction',
      pinned: true,
      sortValue: (row) => row.reference,
      cell: (row) => (
        <div>
          <p className="text-fg font-medium">
            {row.type === 'refund' ? row.gatewayId : `Payment · ${row.gatewayId}`}
          </p>
          <p className="text-fg-3 font-mono text-[11px]">{row.reference || '—'}</p>
        </div>
      ),
    },
    dateCol('createdAt', 'Date', { time: true }),
    {
      id: 'order',
      header: 'Order',
      sortValue: (row) => row.orderNumber,
      cell: (row) => <RefLink href={`/orders/${row.orderId}`}>{row.orderNumber}</RefLink>,
    },
    textCol('customer', 'Customer', (row, ctx) => ctx.get('orders', row.orderId)?.customerName ?? ''),
    {
      id: 'type',
      header: 'Type',
      sortValue: (row) => row.type,
      cell: (row) => (
        <Badge tone={row.type === 'refund' ? 'warning' : 'neutral'}>
          {row.type === 'refund' ? 'Refund' : 'Payment'}
        </Badge>
      ),
    },
    textCol('method', 'Method', (row) => methodLabel(row.method)),
    {
      id: 'amount',
      header: 'Amount',
      align: 'right',
      sortValue: (row) => (row.type === 'refund' ? -row.amount : row.amount),
      cell: (row) => (
        <span className="tabular font-medium">
          {row.type === 'refund' ? '−' : ''}
          {formatMoney(row.amount)}
        </span>
      ),
    },
    {
      id: 'fee',
      header: 'Fee',
      align: 'right',
      defaultHidden: true,
      sortValue: (row) => row.fee,
      cell: (row) => <span className="tabular text-fg-2">{formatMoney(row.fee, true)}</span>,
    },
    statusCol(),
  ],
  filters: [
    statusFilter([
      'captured',
      'authorized',
      'pending',
      'failed',
      'refunded',
      'partially-refunded',
      'processed',
    ]),
    {
      id: 'type',
      label: 'Type',
      type: 'multi',
      options: labelled({ payment: 'Payment', refund: 'Refund' }),
      value: (row) => row.type,
    },
    {
      id: 'method',
      label: 'Method',
      type: 'multi',
      options: labelled({ ...PAYMENT_METHODS, ...REFUND_METHODS }),
      value: (row) => row.method,
    },
    { id: 'amount', label: 'Amount', type: 'range', prefix: '₹', value: (row) => row.amount },
    dateFilter('createdAt', 'Date'),
  ],
  stats: (rows) => {
    const captured = rows.filter(
      (p) =>
        p.type === 'payment' &&
        ['captured', 'refunded', 'partially-refunded'].includes(p.status),
    );
    const refunds = rows.filter((p) => p.type === 'refund' && p.status === 'processed');
    const failed = rows.filter((p) => p.type === 'payment' && p.status === 'failed');
    return [
      {
        label: 'Collected',
        value: formatMoney(sum(captured, (p) => p.amount)),
        hint: `${formatNumber(captured.length)} payments`,
      },
      {
        label: 'Refunded',
        value: formatMoney(sum(refunds, (p) => p.amount)),
        hint: `${formatNumber(refunds.length)} refunds`,
        filter: { type: 'refund' },
      },
      {
        label: 'Failed',
        value: formatNumber(failed.length),
        tone: 'danger',
        hint: `${((failed.length / Math.max(1, failed.length + captured.length)) * 100).toFixed(1)}% of attempts`,
        filter: { status: 'failed' },
      },
      { label: 'Gateway fees', value: formatMoney(sum(rows, (p) => p.fee)) },
    ];
  },
  actions: [
    {
      id: 'refund',
      label: 'Refund',
      icon: RotateCcw,
      primary: true,
      visible: (row) =>
        row.type === 'payment' &&
        (row.status === 'captured' || row.status === 'partially-refunded') &&
        row.refundedAmount < row.amount,
      form: {
        title: (rows) => `Refund payment for ${rows[0]!.orderNumber}`,
        fields: [
          field('amount', 'Amount', 'currency', { required: true, min: 1 }),
          field('reason', 'Reason', 'text', { required: true, span: 'full' }),
        ],
        initial: (rows) => ({ amount: rows[0]!.amount - rows[0]!.refundedAmount, reason: '' }),
        submitLabel: 'Refund',
      },
      run: async ([row], ctx, values) => {
        const amount = Number(values.amount);
        if (amount > row!.amount - row!.refundedAmount) {
          ctx.toast({ title: 'Refund exceeds what is left on the payment', tone: 'error' });
          return;
        }
        await ctx.api(`/orders/${row!.orderId}/refunds`, {
          method: 'POST',
          body: { amount: Math.round(amount * 100), reason: String(values.reason), method: 'ORIGINAL' },
        });
        await ctx.refresh('payments', 'orders');
        ctx.toast({
          title: 'Refund issued',
          description: `${formatMoney(amount)} back to the customer.`,
        });
      },
    },
    {
      id: 'retry-refund',
      label: 'Retry refund',
      icon: RotateCcw,
      primary: true,
      visible: (row) => row.type === 'refund' && row.status === 'failed',
      run: async ([row], ctx) => {
        await ctx.api(`/refunds/${row!.id}/retry`, { method: 'POST' });
        await ctx.refresh('payments', 'orders');
        ctx.toast({ title: 'Refund retried' });
      },
    },
    {
      id: 'mark-processed',
      label: 'Mark as paid out',
      icon: CheckCircle2,
      primary: true,
      visible: (row) => row.type === 'refund' && row.status === 'pending',
      form: {
        title: 'Record the payout',
        description: 'For refunds paid by bank transfer outside the gateway.',
        fields: [
          field('reference', 'Transfer reference', 'text', {
            required: true,
            span: 'full',
            placeholder: 'UTR / transaction ID',
          }),
        ],
        submitLabel: 'Mark as paid out',
      },
      run: async ([row], ctx, values) => {
        await ctx.api(`/refunds/${row!.id}/processed`, {
          method: 'POST',
          body: { reference: String(values.reference) },
        });
        await ctx.refresh('payments', 'orders');
        ctx.toast({ title: 'Refund marked as paid out' });
      },
    },
  ],
  detail: {
    summary: (row) => [
      { label: 'Amount', value: `${row.type === 'refund' ? '−' : ''}${formatMoney(row.amount)}` },
      ...(row.type === 'payment'
        ? [
            { label: 'Gateway fee', value: formatMoney(row.fee, true) },
            { label: 'Refunded', value: formatMoney(row.refundedAmount) },
          ]
        : [{ label: 'Reason', value: row.reason || '—' }]),
      {
        label: row.type === 'refund' ? 'Processed' : 'Captured',
        value: row.settledAt ? formatDate(row.settledAt, true) : 'Pending',
        hint: row.failureReason || undefined,
      },
    ],
  },
};

/* -------------------------------------------------------------------------- */

const SHIPMENT_FLOW: ShipmentStatus[] = [
  'label-created',
  'picked-up',
  'in-transit',
  'out-for-delivery',
  'delivered',
];

export const shipmentsResource: ResourceConfig<Shipment> = {
  key: 'shipments',
  module: 'shipments',
  singular: 'shipment',
  plural: 'Shipments',
  description: 'Shipments, tracking events and delivery exceptions. Create shipments from an order.',
  icon: Truck,
  idPrefix: 'SHP',
  title: (row) => `Shipment ${row.awb || row.orderNumber}`,
  subtitle: (row, ctx) =>
    `${ctx.get('shipping-carriers', row.carrierId)?.name ?? 'Carrier'} · Order ${row.orderNumber}`,
  status: (row) => row.status,
  searchText: (row, ctx) =>
    `${row.awb} ${row.orderNumber} ${ctx.get('orders', row.orderId)?.customerName ?? ''}`,
  defaultSort: { id: 'createdAt', desc: true },
  columns: [
    {
      id: 'awb',
      header: 'AWB',
      pinned: true,
      sortValue: (row) => row.awb,
      cell: (row) => (
        <p className="text-fg font-mono text-xs font-medium">{row.awb || 'Awaiting AWB'}</p>
      ),
    },
    {
      id: 'order',
      header: 'Order',
      sortValue: (row) => row.orderNumber,
      cell: (row) => <RefLink href={`/orders/${row.orderId}`}>{row.orderNumber}</RefLink>,
    },
    textCol(
      'carrier',
      'Carrier',
      (row, ctx) => ctx.get('shipping-carriers', row.carrierId)?.name ?? '',
    ),
    textCol(
      'destination',
      'Destination',
      (row, ctx) => ctx.get('orders', row.orderId)?.shippingAddress.city ?? '',
    ),
    {
      id: 'service',
      header: 'Service',
      sortValue: (row) => row.service,
      cell: (row) => (
        <Badge tone={row.service === 'surface' ? 'neutral' : 'accent'}>{row.service}</Badge>
      ),
    },
    dateCol('eta', 'ETA'),
    moneyLike('cost', 'Cost'),
    moneyLike('codAmount', 'COD', true),
    dateCol('createdAt', 'Created', { relative: true }),
    statusCol(),
  ],
  filters: [
    statusFilter([
      'label-created',
      'picked-up',
      'in-transit',
      'out-for-delivery',
      'delivered',
      'exception',
      'rto',
      'cancelled',
    ]),
    {
      id: 'carrier',
      label: 'Carrier',
      type: 'multi',
      options: refOptions('shipping-carriers', (c) => c.name),
      value: (row) => row.carrierId,
    },
    {
      id: 'service',
      label: 'Service',
      type: 'multi',
      options: opts('surface', 'express', 'same-day'),
      value: (row) => row.service,
    },
    { id: 'cod', label: 'Cash on delivery', type: 'boolean', value: (row) => row.codAmount > 0 },
    dateFilter('createdAt', 'Shipped'),
  ],
  stats: (rows) => [
    {
      label: 'Awaiting pickup',
      value: formatNumber(rows.filter((s) => s.status === 'label-created').length),
      filter: { status: 'label-created' },
    },
    {
      label: 'In transit',
      value: formatNumber(
        rows.filter((s) => ['picked-up', 'in-transit', 'out-for-delivery'].includes(s.status))
          .length,
      ),
      tone: 'info',
      filter: { status: 'picked-up,in-transit,out-for-delivery' },
    },
    {
      label: 'Exceptions',
      value: formatNumber(
        rows.filter((s) => s.status === 'exception' || s.status === 'rto').length,
      ),
      tone: 'danger',
      filter: { status: 'exception,rto' },
    },
    {
      label: 'Shipping spend',
      value: formatMoney(sum(rows, (s) => s.cost)),
      hint: `${formatMoney(Math.round(sum(rows, (s) => s.cost) / Math.max(1, rows.length)))} per parcel`,
    },
  ],
  canCreate: false,
  canEdit: false,
  canDelete: false,
  actions: [
    {
      id: 'advance',
      label: 'Update tracking',
      icon: ClipboardCheck,
      primary: true,
      visible: (row) => !['delivered', 'rto', 'cancelled'].includes(row.status),
      form: {
        title: 'Update tracking',
        description: 'Add a scan event. A delivered shipment also completes the order.',
        fields: [
          field('status', 'New status', 'select', {
            required: true,
            options: labelled({
              'picked-up': 'Picked up',
              'in-transit': 'In transit',
              'out-for-delivery': 'Out for delivery',
              delivered: 'Delivered',
              exception: 'Exception',
              rto: 'Returning to origin',
            }),
          }),
          field('location', 'Location', 'text', { required: true }),
          field('note', 'Scan note', 'text', {
            span: 'full',
            placeholder: 'e.g. Delivery attempted, customer unavailable',
          }),
        ],
        initial: (rows, ctx) => ({
          status:
            SHIPMENT_FLOW[
              Math.min(SHIPMENT_FLOW.indexOf(rows[0]!.status) + 1, SHIPMENT_FLOW.length - 1)
            ] ?? 'in-transit',
          location: ctx.get('orders', rows[0]!.orderId)?.shippingAddress.city ?? '',
          note: '',
        }),
        submitLabel: 'Add event',
      },
      run: async ([row], ctx, values) => {
        const status = String(values.status);
        await ctx.api(`/shipments/${row!.id}/events`, {
          method: 'POST',
          body: {
            status: status.toUpperCase().replace(/-/g, '_'),
            location: String(values.location),
            description: String(values.note || statusLabel(status)),
          },
        });
        await ctx.refresh('shipments', 'orders');
        ctx.toast({ title: 'Tracking updated', description: statusLabel(status) });
      },
    },
  ],
  detail: {
    summary: (row, ctx) => [
      { label: 'Status', value: <StatusBadge value={row.status} />, hint: row.events[0]?.location },
      {
        label: 'ETA',
        value: row.eta ? formatDate(row.eta) : '—',
        hint: row.deliveredAt ? `Delivered ${formatDate(row.deliveredAt, true)}` : row.service,
      },
      {
        label: 'Cost',
        value: formatMoney(row.cost),
        hint: `${row.packages} pkg · ${row.weight} g`,
      },
      {
        label: 'COD to collect',
        value: row.codAmount ? formatMoney(row.codAmount) : 'Prepaid',
        hint: ctx.get('shipping-carriers', row.carrierId)?.name,
      },
    ],
    tabs: [
      {
        id: 'tracking',
        label: 'Tracking',
        count: (row) => row.events.length,
        render: (row) =>
          row.events.length ? (
            <ol className="space-y-0 px-5 py-4">
              {row.events.map((event, index) => (
                <li key={`${event.at}-${index}`} className="relative flex gap-4 pb-5 last:pb-0">
                  {index < row.events.length - 1 && (
                    <span className="bg-border absolute top-3 left-[5px] h-full w-px" aria-hidden />
                  )}
                  <span
                    className={`relative mt-1.5 size-[11px] shrink-0 rounded-full ring-4 ring-[var(--surface)] ${index === 0 ? 'bg-accent' : 'bg-border-strong'}`}
                  />
                  <div>
                    <p className="text-fg text-sm font-medium">
                      {statusLabel(event.status)}
                      {event.description && event.description !== statusLabel(event.status)
                        ? `: ${event.description}`
                        : ''}
                    </p>
                    <p className="text-fg-3 text-xs">
                      {[event.location, formatDate(event.at, true)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-fg-3 px-5 py-8 text-center text-sm">No tracking events yet.</p>
          ),
      },
    ],
  },
};

function statusLabel(status: string) {
  return (
    {
      'picked-up': 'Picked up',
      'in-transit': 'In transit',
      'out-for-delivery': 'Out for delivery',
      delivered: 'Delivered',
      exception: 'Exception',
      rto: 'Returning to origin',
      'label-created': 'Label created',
      cancelled: 'Cancelled',
    }[status] ?? status
  );
}

function moneyLike(id: 'cost' | 'codAmount', header: string, defaultHidden = false) {
  return {
    id,
    header,
    align: 'right' as const,
    defaultHidden,
    sortValue: (row: Shipment) => row[id],
    cell: (row: Shipment) =>
      row[id] ? <span className="tabular">{formatMoney(row[id])}</span> : muted('—'),
  };
}

/* -------------------------------------------------------------------------- */

const RESOLUTIONS = { refund: 'Refund', 'store-credit': 'Store credit' } as const;

/** Runs a return workflow step and reloads what it changed. */
async function returnStep(
  ctx: ActionCtx,
  row: ReturnRequest,
  step: 'approve' | 'reject' | 'in-transit' | 'receive' | 'refund' | 'close',
  body?: Record<string, unknown>,
) {
  await ctx.api(`/returns/${row.id}/${step}`, { method: 'POST', body: body ?? {} });
  await ctx.refresh('returns', 'orders', 'payments', 'inventory');
}

export const returnsResource: ResourceConfig<ReturnRequest> = {
  key: 'returns',
  module: 'returns',
  singular: 'return',
  plural: 'Returns & refunds',
  description:
    'Return requests customers raise from their account, from approval and pickup through inspection and refund.',
  icon: PackageOpen,
  idPrefix: 'RET',
  title: (row) => `Return ${row.number}`,
  subtitle: (row, ctx) =>
    `${customerName(ctx, row.customerId)} · Order ${row.orderNumber || orderNumber(ctx, row.orderId)} · ${row.reason}`,
  status: (row) => row.status,
  searchText: (row, ctx) =>
    `${row.number} ${row.orderNumber} ${customerName(ctx, row.customerId)} ${row.lines.map((l) => l.name).join(' ')} ${row.reason}`,
  defaultSort: { id: 'createdAt', desc: true },
  columns: [
    {
      id: 'number',
      header: 'Return',
      pinned: true,
      sortValue: (row) => row.number,
      cell: (row) => <span className="text-fg font-medium">{row.number}</span>,
    },
    {
      id: 'order',
      header: 'Order',
      sortValue: (row) => row.orderNumber,
      cell: (row, ctx) => (
        <RefLink href={`/orders/${row.orderId}`}>
          {row.orderNumber || orderNumber(ctx, row.orderId)}
        </RefLink>
      ),
    },
    textCol('customer', 'Customer', (row, ctx) => customerName(ctx, row.customerId)),
    textCol('items', 'Items', (row) => row.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ')),
    textCol('reason', 'Reason'),
    {
      id: 'resolution',
      header: 'Resolution',
      sortValue: (row) => row.resolution,
      cell: (row) => <Badge>{RESOLUTIONS[row.resolution] ?? row.resolution}</Badge>,
    },
    {
      id: 'refundAmount',
      header: 'Value',
      align: 'right',
      sortValue: (row) => row.refundAmount,
      cell: (row) => <span className="tabular">{formatMoney(row.refundAmount)}</span>,
    },
    dateCol('createdAt', 'Requested', { relative: true }),
    statusCol(),
  ],
  filters: [
    statusFilter([
      'requested',
      'approved',
      'in-transit',
      'received',
      'refunded',
      'rejected',
      'closed',
    ]),
    {
      id: 'reason',
      label: 'Reason',
      type: 'multi',
      options: (ctx) =>
        [...new Set(ctx.db.returns.map((r) => r.reason))].sort().map((r) => ({ value: r, label: r })),
      value: (row) => row.reason,
    },
    {
      id: 'resolution',
      label: 'Resolution',
      type: 'multi',
      options: labelled(RESOLUTIONS),
      value: (row) => row.resolution,
    },
    dateFilter('createdAt', 'Requested'),
  ],
  stats: (rows) => [
    {
      label: 'Awaiting approval',
      value: formatNumber(rows.filter((r) => r.status === 'requested').length),
      tone: 'warning',
      filter: { status: 'requested' },
    },
    {
      label: 'Coming back',
      value: formatNumber(
        rows.filter((r) => r.status === 'approved' || r.status === 'in-transit').length,
      ),
      tone: 'info',
      filter: { status: 'approved,in-transit' },
    },
    {
      label: 'Ready to refund',
      value: formatNumber(rows.filter((r) => r.status === 'received').length),
      tone: 'accent',
      filter: { status: 'received' },
    },
    {
      label: 'Refunded value',
      value: formatMoney(
        sum(
          rows.filter((r) => r.status === 'refunded'),
          (r) => r.refundAmount,
        ),
      ),
    },
  ],
  canCreate: false,
  canEdit: false,
  canDelete: false,
  actions: [
    {
      id: 'approve',
      label: 'Approve',
      icon: CheckCircle2,
      primary: true,
      bulk: true,
      visible: (row) => row.status === 'requested',
      run: async (rows, ctx) => {
        const ready = rows.filter((r) => r.status === 'requested');
        for (const row of ready) await returnStep(ctx, row, 'approve');
        ctx.toast({
          title: `${ready.length} return${ready.length === 1 ? '' : 's'} approved`,
          description: 'The customer has been told how to send the items back.',
        });
      },
    },
    {
      id: 'reject',
      label: 'Reject',
      icon: XCircle,
      tone: 'danger',
      visible: (row) => row.status === 'requested',
      form: {
        title: (rows) => `Reject return ${rows[0]!.number}?`,
        fields: [
          field('reason', 'Reason shown to the customer', 'textarea', {
            required: true,
            span: 'full',
            rows: 3,
            placeholder: 'e.g. The request was made after the return window closed.',
          }),
        ],
        initial: () => ({ reason: '' }),
        submitLabel: 'Reject return',
      },
      run: async ([row], ctx, values) => {
        await returnStep(ctx, row!, 'reject', { reason: String(values.reason) });
        ctx.toast({ title: 'Return rejected', description: 'The customer has been notified.' });
      },
    },
    {
      id: 'transit',
      label: 'Mark picked up',
      icon: Truck,
      primary: true,
      visible: (row) => row.status === 'approved',
      run: async ([row], ctx) => {
        await returnStep(ctx, row!, 'in-transit');
        ctx.toast({ title: 'Return in transit' });
      },
    },
    {
      id: 'receive',
      label: 'Receive & inspect',
      icon: PackageCheck,
      primary: true,
      visible: (row) => row.status === 'in-transit' || row.status === 'approved',
      form: {
        title: (rows) => `Receive return ${rows[0]!.number}`,
        description: 'Record the condition of the returned items.',
        fields: [
          field('condition', 'Condition', 'radio', {
            span: 'full',
            options: labelled({
              resellable: 'Resellable: return to stock',
              damaged: 'Damaged: write off',
            }),
          }),
          field('warehouseId', 'Restock at', 'select', {
            visible: (v) => v.condition === 'resellable',
            options: refOptions(
              'warehouses',
              (w) => w.name,
              (w) => w.status === 'active',
            ),
          }),
          field('note', 'Inspection note', 'textarea', { span: 'full', rows: 2 }),
          field('refund', 'Refund straight away', 'switch', { span: 'full' }),
        ],
        initial: (rows, ctx) => ({
          condition: 'resellable',
          warehouseId:
            ctx.get('orders', rows[0]!.orderId)?.warehouseId ||
            ctx.db.warehouses.find((w) => w.isDefault)?.id ||
            '',
          note: '',
          refund: false,
        }),
        submitLabel: 'Mark as received',
      },
      run: async ([row], ctx, values) => {
        const condition = String(values.condition);
        await returnStep(ctx, row!, 'receive', {
          condition: condition.toUpperCase(),
          warehouseId: condition === 'resellable' ? String(values.warehouseId) || undefined : undefined,
          note: values.note ? String(values.note) : undefined,
          refund: Boolean(values.refund),
        });
        ctx.toast({
          title: 'Return received',
          description:
            condition === 'resellable' ? 'Items added back to stock.' : 'Items written off.',
        });
      },
    },
    {
      id: 'refund',
      label: 'Issue refund',
      icon: Undo2,
      primary: true,
      visible: (row) => row.status === 'received',
      confirm: {
        title: (rows) => `Refund ${formatMoney(rows[0]!.refundAmount)}?`,
        description: (rows) =>
          rows[0]!.resolution === 'store-credit'
            ? 'The customer chose store credit, so the amount is added to their points balance.'
            : 'The amount goes back to the original payment method.',
        confirmLabel: 'Refund',
      },
      run: async ([row], ctx) => {
        await returnStep(ctx, row!, 'refund');
        ctx.toast({ title: 'Refund issued', description: formatMoney(row!.refundAmount) });
      },
    },
    {
      id: 'close',
      label: 'Close',
      visible: (row) => row.status === 'refunded' || row.status === 'rejected',
      run: async ([row], ctx) => {
        await returnStep(ctx, row!, 'close');
        ctx.toast({ title: 'Return closed' });
      },
    },
  ],
  detail: {
    summary: (row, ctx) => {
      const customer = ctx.get('customers', row.customerId);
      return [
        {
          label: 'Refund value',
          value: formatMoney(row.refundAmount),
          hint: row.resolution === 'store-credit' ? 'As store credit' : 'To original payment',
        },
        {
          label: 'Condition',
          value:
            row.condition === 'unknown'
              ? 'Not inspected'
              : row.condition === 'resellable'
                ? 'Resellable'
                : 'Damaged',
        },
        {
          label: 'Customer',
          value: (
            <RefLink href={`/customers/${row.customerId}`}>
              {customerName(ctx, row.customerId)}
            </RefLink>
          ),
          hint: customer ? `${customer.ordersCount} orders` : undefined,
        },
      ];
    },
    tabs: [
      {
        id: 'items',
        label: 'Items',
        count: (row) => row.lines.length,
        render: (row) => (
          <MiniTable
            rows={row.lines}
            href={(l) => `/products/${l.productId}`}
            columns={[
              { header: 'Product', cell: (l) => <span className="font-medium">{l.name}</span> },
              { header: 'Qty', align: 'right', cell: (l) => l.quantity },
              { header: 'Price', align: 'right', cell: (l) => formatMoney(l.price) },
            ]}
          />
        ),
      },
      {
        id: 'notes',
        label: 'Notes',
        count: (row) =>
          (row.customerComment ? 1 : 0) + (row.staffNote ? 1 : 0) + (row.rejectionReason ? 1 : 0),
        render: (row) => (
          <ul className="divide-border divide-y">
            {row.customerComment && (
              <li className="px-5 py-3">
                <p className="text-fg text-sm">“{row.customerComment}”</p>
                <p className="text-fg-3 mt-1 text-xs">
                  Customer comment · {timeAgo(row.createdAt)}
                </p>
              </li>
            )}
            {row.staffNote && (
              <li className="px-5 py-3">
                <p className="text-fg text-sm">{row.staffNote}</p>
                <p className="text-fg-3 mt-1 text-xs">Staff note</p>
              </li>
            )}
            {row.rejectionReason && (
              <li className="px-5 py-3">
                <p className="text-fg text-sm">{row.rejectionReason}</p>
                <p className="text-fg-3 mt-1 text-xs">Rejection reason (shown to the customer)</p>
              </li>
            )}
            {!row.customerComment && !row.staffNote && !row.rejectionReason && (
              <li className="text-fg-3 px-5 py-8 text-center text-sm">No notes yet.</li>
            )}
          </ul>
        ),
      },
    ],
  },
};

export { mono };
