'use client';

import { Check, FileText, Mail, MapPin, MessageSquarePlus, Phone, Tag, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { MiniTable } from '@/components/data/mini-table';
import { ActivityFeed, SummaryStrip } from '@/components/resource/resource-detail';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/controls';
import { Avatar, Badge, Card, CardHeader, StatusBadge, Thumb } from '@/components/ui/display';
import { api, errorMessage } from '@/lib/api/client';
import { useActionCtx } from '@/lib/resources/ctx';
import { CHANNELS, PAYMENT_METHODS } from '@/lib/resources/sales';
import type { Order, OrderStatus } from '@/lib/types';
import { cn, formatDate, formatMoney, sum, timeAgo } from '@/lib/utils';

const FLOW: { status: OrderStatus; label: string }[] = [
  { status: 'pending', label: 'Placed' },
  { status: 'confirmed', label: 'Confirmed' },
  { status: 'processing', label: 'Processing' },
  { status: 'packed', label: 'Packed' },
  { status: 'shipped', label: 'Shipped' },
  { status: 'delivered', label: 'Delivered' },
];

/** Where each status sits on the progress bar. */
const STEP: Partial<Record<OrderStatus, number>> = {
  pending: 0,
  confirmed: 1,
  processing: 2,
  packed: 3,
  'partially-shipped': 4,
  shipped: 4,
  'out-for-delivery': 4,
  delivered: 5,
  returned: 5,
};

function Stepper({ order }: { order: Order }) {
  const cancelled = order.status === 'cancelled';
  const index = cancelled ? 0 : (STEP[order.status] ?? 0);
  const finished = order.status === 'delivered' || order.status === 'returned';
  const dates: Record<number, string> = { 0: order.createdAt, 5: order.deliveredAt };
  return (
    <Card className="px-5 py-4">
      <ol className="flex items-start" aria-label="Order progress">
        {FLOW.map((step, i) => {
          const done = i < index || (i === index && (finished || cancelled));
          const current = i === index && !finished && !cancelled;
          const at = dates[i];
          return (
            <li
              key={step.status}
              className="relative flex flex-1 flex-col items-center text-center"
              aria-current={current ? 'step' : undefined}
            >
              {i > 0 && (
                <span
                  className={cn(
                    'absolute top-3 right-1/2 h-0.5 w-full -translate-y-1/2',
                    i <= index && !cancelled ? 'bg-accent' : 'bg-border',
                  )}
                  aria-hidden
                />
              )}
              <span
                className={cn(
                  'relative z-10 flex size-6 items-center justify-center rounded-full border-2 text-[11px] font-semibold',
                  done
                    ? 'bg-accent border-accent text-on-accent'
                    : current
                      ? 'border-accent bg-surface text-accent-text'
                      : 'border-border-strong bg-surface text-fg-3',
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span
                className={cn('mt-1.5 text-xs font-medium', done || current ? 'text-fg' : 'text-fg-3')}
              >
                {step.label}
              </span>
              <span className="text-fg-3 hidden text-[11px] sm:block">
                {at && (done || current) ? formatDate(at) : ' '}
              </span>
            </li>
          );
        })}
      </ol>
      {(cancelled || order.status === 'returned') && (
        <p
          className={cn(
            'mt-3 flex items-center justify-center gap-1.5 text-[13px] font-medium',
            cancelled ? 'text-danger' : 'text-warning',
          )}
        >
          <X className="size-4" />
          {cancelled ? 'This order was cancelled' : 'This order was returned'}
          {cancelled && order.cancelReason && (
            <span className="text-fg-3 font-normal">· {order.cancelReason}</span>
          )}
        </p>
      )}
    </Card>
  );
}

/** Opens a printable invoice; the API needs the staff token, so it is fetched, not linked. */
async function openInvoice(orderId: string, invoiceId: string) {
  const tab = window.open('', '_blank');
  const html = await api<string>(`/orders/${orderId}/invoices/${invoiceId}`, { text: true });
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  if (tab) tab.location.href = url;
  else window.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function OrderDetail({ row }: { row: Order }) {
  const ctx = useActionCtx();
  const [note, setNote] = useState('');
  const customer = ctx.get('customers', row.customerId);
  const payments = ctx.db.payments.filter((p) => p.orderId === row.id);
  const shipments = ctx.db.shipments.filter((s) => s.orderId === row.id);
  const returns = ctx.db.returns.filter((r) => r.orderId === row.id);
  const refunded = row.refunded;
  const paid = sum(
    payments.filter((p) => p.type === 'payment' && (p.status === 'captured' || p.status === 'partially-refunded' || p.status === 'refunded')),
    (p) => p.amount,
  );
  const [saving, setSaving] = useState(false);
  const units = sum(row.lines, (l) => l.quantity);

  const addNote = async () => {
    if (!note.trim()) return;
    setSaving(true);
    try {
      await ctx.api(`/orders/${row.id}/notes`, { method: 'POST', body: { note: note.trim() } });
      await ctx.reload('orders', row.id);
      setNote('');
      ctx.toast({ title: 'Note added' });
    } catch (error) {
      ctx.toast({ title: 'Note not saved', description: errorMessage(error), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const events = [
    ...row.timeline.map((e) => ({ ...e, kind: 'event' as const })),
    ...row.notes.map((n) => ({
      at: n.at,
      label: n.text,
      by: n.by,
      note: undefined,
      kind: 'note' as const,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  return (
    <div className="space-y-5">
      <Stepper order={row} />
      <SummaryStrip
        items={[
          {
            label: 'Order total',
            value: formatMoney(row.total),
            hint: `${units} item${units === 1 ? '' : 's'}`,
          },
          {
            label: 'Payment',
            value: <StatusBadge value={row.paymentStatus} />,
            hint: `${PAYMENT_METHODS[row.paymentMethod] ?? row.paymentMethod}${refunded ? ` · ${formatMoney(refunded)} refunded` : ''}`,
          },
          {
            label: 'Channel',
            value: CHANNELS[row.channel] ?? row.channel,
            hint: `Ships from ${ctx.get('warehouses', row.warehouseId)?.name ?? '—'}`,
          },
          { label: 'Placed', value: timeAgo(row.createdAt), hint: formatDate(row.createdAt, true) },
        ]}
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader
              title="Items"
              description={`${row.lines.length} product${row.lines.length === 1 ? '' : 's'}, ${units} unit${units === 1 ? '' : 's'}`}
            />
            <ul className="divide-border border-border divide-y border-t">
              {row.lines.map((line) => {
                return (
                  <li key={line.id ?? line.variantId} className="flex items-center gap-4 px-5 py-3">
                    <Thumb src={line.image} alt="" size={48} />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/products/${line.productId}`}
                        className="text-fg text-[13px] font-medium hover:underline"
                      >
                        {line.name}
                      </Link>
                      <p className="text-fg-3 text-xs">
                        {line.sku}
                        {line.variantTitle && ` · ${line.variantTitle}`}
                      </p>
                    </div>
                    <span className="text-fg-2 tabular text-[13px]">
                      {formatMoney(line.price)} × {line.quantity}
                    </span>
                    <span className="text-fg tabular w-24 text-right text-[13px] font-medium">
                      {formatMoney(line.price * line.quantity)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <dl className="border-border space-y-1.5 border-t px-5 py-4 text-[13px]">
              <div className="flex justify-between">
                <dt className="text-fg-2">Subtotal</dt>
                <dd className="text-fg tabular">{formatMoney(row.subtotal)}</dd>
              </div>
              {row.discount > 0 && (
                <div className="flex justify-between">
                  <dt className="text-fg-2">
                    Discount{' '}
                    {row.couponCode && <Badge className="ml-1 font-mono">{row.couponCode}</Badge>}
                  </dt>
                  <dd className="text-success tabular">−{formatMoney(row.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-fg-2">Shipping</dt>
                <dd className="text-fg tabular">
                  {row.shipping ? formatMoney(row.shipping) : 'Free'}
                </dd>
              </div>
              {row.codFee > 0 && (
                <div className="flex justify-between">
                  <dt className="text-fg-2">Cash on delivery fee</dt>
                  <dd className="text-fg tabular">{formatMoney(row.codFee)}</dd>
                </div>
              )}
              {row.giftWrapFee > 0 && (
                <div className="flex justify-between">
                  <dt className="text-fg-2">Gift wrap</dt>
                  <dd className="text-fg tabular">{formatMoney(row.giftWrapFee)}</dd>
                </div>
              )}
              {row.pointsDiscount > 0 && (
                <div className="flex justify-between">
                  <dt className="text-fg-2">Loyalty points</dt>
                  <dd className="text-success tabular">−{formatMoney(row.pointsDiscount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-fg-3 text-xs">Includes GST</dt>
                <dd className="text-fg-3 tabular text-xs">{formatMoney(row.tax)}</dd>
              </div>
              <div className="border-border flex justify-between border-t pt-2 text-sm font-semibold">
                <dt className="text-fg">Total</dt>
                <dd className="text-fg tabular">{formatMoney(row.total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-fg-2">Paid by customer</dt>
                <dd className="text-fg tabular">{formatMoney(paid)}</dd>
              </div>
              {refunded > 0 && (
                <>
                  <div className="flex justify-between">
                    <dt className="text-fg-2">Refunded</dt>
                    <dd className="text-danger tabular">−{formatMoney(refunded)}</dd>
                  </div>
                  <div className="flex justify-between font-medium">
                    <dt className="text-fg">Net</dt>
                    <dd className="text-fg tabular">{formatMoney(paid - refunded)}</dd>
                  </div>
                </>
              )}
            </dl>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Payments"
              description={payments.length ? undefined : 'No payment recorded yet.'}
            />
            {payments.length > 0 && (
              <div className="border-border border-t">
                <MiniTable
                  rows={payments}
                  href={(p) => `/payments/${p.id}`}
                  columns={[
                    {
                      header: 'Reference',
                      cell: (p) => <span className="font-mono text-xs">{p.reference || p.gatewayId}</span>,
                    },
                    {
                      header: 'Type',
                      cell: (p) =>
                        p.type === 'refund' ? <Badge tone="warning">Refund</Badge> : 'Payment',
                    },
                    {
                      header: 'Via',
                      cell: (p) => (p.type === 'refund' ? p.method : p.gatewayId),
                    },
                    { header: 'Date', cell: (p) => formatDate(p.createdAt, true) },
                    { header: 'Amount', align: 'right', cell: (p) => formatMoney(p.amount) },
                    { header: 'Status', cell: (p) => <StatusBadge value={p.status} /> },
                  ]}
                />
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Shipments"
              description={
                shipments.length
                  ? undefined
                  : 'Not shipped yet. Use “Ship” once the order is packed.'
              }
            />
            {shipments.length > 0 && (
              <div className="border-border border-t">
                <MiniTable
                  rows={shipments}
                  href={(s) => `/shipments/${s.id}`}
                  columns={[
                    {
                      header: 'AWB',
                      cell: (s) => <span className="font-mono text-xs">{s.awb}</span>,
                    },
                    {
                      header: 'Carrier',
                      cell: (s) => ctx.get('shipping-carriers', s.carrierId)?.name,
                    },
                    { header: 'Latest', cell: (s) => s.events.at(-1)?.location ?? '—' },
                    {
                      header: 'ETA',
                      cell: (s) =>
                        s.deliveredAt
                          ? `Delivered ${formatDate(s.deliveredAt)}`
                          : formatDate(s.eta),
                    },
                    { header: 'Status', cell: (s) => <StatusBadge value={s.status} /> },
                  ]}
                />
              </div>
            )}
          </Card>

          {returns.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader title="Returns" />
              <div className="border-border border-t">
                <MiniTable
                  rows={returns}
                  href={(r) => `/returns/${r.id}`}
                  columns={[
                    { header: 'Return', cell: (r) => <span className="font-medium">{r.number}</span> },
                    { header: 'Reason', cell: (r) => r.reason },
                    { header: 'Refund', align: 'right', cell: (r) => formatMoney(r.refundAmount) },
                    { header: 'Status', cell: (r) => <StatusBadge value={r.status} /> },
                  ]}
                />
              </div>
            </Card>
          )}

          {row.invoices.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader title="Invoices" description="GST tax invoices and credit notes" />
              <ul className="divide-border border-border divide-y border-t">
                {row.invoices.map((invoice) => (
                  <li key={invoice.id} className="flex items-center gap-3 px-5 py-2.5 text-[13px]">
                    <FileText className="text-fg-3 size-4" />
                    <span className="min-w-0 flex-1">
                      <span className="text-fg font-medium">{invoice.number}</span>
                      <span className="text-fg-3 block text-xs">
                        {invoice.type === 'credit-note' ? 'Credit note' : 'Tax invoice'} ·{' '}
                        {formatDate(invoice.issuedAt)}
                      </span>
                    </span>
                    <span className="text-fg tabular">{formatMoney(invoice.total)}</span>
                    <Button
                      size="sm"
                      onClick={() =>
                        openInvoice(row.id, invoice.id).catch((error) =>
                          ctx.toast({ title: 'Invoice unavailable', description: errorMessage(error), tone: 'error' }),
                        )
                      }
                    >
                      View
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="Timeline" description="Status changes and staff notes." />
            <div className="px-5 pb-2">
              <div className="flex gap-2">
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Add a note for the team (not visible to the customer)…"
                  aria-label="New note"
                  className="min-h-0"
                />
              </div>
              <div className="mt-2 flex justify-end">
                <Button
                  size="sm"
                  icon={<MessageSquarePlus />}
                  disabled={!note.trim() || saving}
                  onClick={() => void addNote()}
                >
                  Add note
                </Button>
              </div>
            </div>
            <ol className="px-5 pt-2 pb-5">
              {events.map((event, index) => (
                <li key={`${event.at}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
                  {index < events.length - 1 && (
                    <span
                      className="bg-border absolute top-5 bottom-0 left-[5px] w-px"
                      aria-hidden
                    />
                  )}
                  <span
                    className={cn(
                      'relative mt-1.5 size-[11px] shrink-0 rounded-full border-2',
                      event.kind === 'note'
                        ? 'border-warning bg-warning-soft'
                        : index === 0
                          ? 'border-accent bg-accent'
                          : 'border-border-strong bg-surface',
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1 text-[13px]">
                    {event.kind === 'note' ? (
                      <div className="bg-warning-soft/50 border-warning/30 rounded-lg border px-3 py-2">
                        <p className="text-fg whitespace-pre-line">{event.label}</p>
                        <p className="text-fg-3 mt-1 text-xs">
                          Note by {event.by} · {formatDate(event.at, true)}
                        </p>
                      </div>
                    ) : (
                      <>
                        <p className="text-fg font-medium">{event.label}</p>
                        {event.note && <p className="text-fg-2">{event.note}</p>}
                        <p className="text-fg-3 text-xs">
                          {event.by} · {formatDate(event.at, true)}
                        </p>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card>
            <CardHeader title="Customer" />
            {customer ? (
              <div className="space-y-4 px-5 pb-5 text-[13px]">
                <Link href={`/customers/${customer.id}`} className="group flex items-center gap-3">
                  <Avatar name={customer.name} />
                  <div className="min-w-0">
                    <p className="text-fg font-medium group-hover:underline">{customer.name}</p>
                    <p className="text-fg-3 text-xs">
                      {customer.ordersCount} order{customer.ordersCount === 1 ? '' : 's'} ·{' '}
                      {formatMoney(customer.totalSpent)} lifetime
                    </p>
                  </div>
                </Link>
                <div className="space-y-1.5">
                  <a
                    href={`mailto:${customer.email}`}
                    className="text-fg-2 hover:text-fg flex items-center gap-2"
                  >
                    <Mail className="text-fg-3 size-3.5" />
                    {customer.email}
                  </a>
                  {customer.phone && (
                  <a
                    href={`tel:${customer.phone.replace(/\s/g, '')}`}
                    className="text-fg-2 hover:text-fg flex items-center gap-2"
                  >
                    <Phone className="text-fg-3 size-3.5" />
                    {customer.phone}
                  </a>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  <StatusBadge value={customer.segment} />
                  {ctx.get('loyalty-tiers', customer.tierId)?.name && (
                    <Badge>{ctx.get('loyalty-tiers', customer.tierId)!.name}</Badge>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-fg-2 space-y-1 px-5 pb-5 text-[13px]">
                <p>{row.customerName || 'Guest checkout'}</p>
                {row.email && <p className="text-fg-3">{row.email}</p>}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Shipping address" />
            <address className="text-fg-2 flex gap-2 px-5 pb-5 text-[13px] leading-relaxed not-italic">
              <MapPin className="text-fg-3 mt-0.5 size-3.5 shrink-0" />
              <span>
                <span className="text-fg font-medium">{row.shippingAddress.name}</span>
                <br />
                {row.shippingAddress.line1}
                <br />
                {row.shippingAddress.city}, {row.shippingAddress.state}{' '}
                {row.shippingAddress.pincode}
                <br />
                {row.shippingAddress.phone}
              </span>
            </address>
          </Card>
          {row.tags.length > 0 && (
            <Card>
              <CardHeader title="Tags" />
              <div className="flex flex-wrap gap-1.5 px-5 pb-5">
                {row.tags.map((tag) => (
                  <Badge key={tag}>
                    <Tag className="size-3" />
                    {tag}
                  </Badge>
                ))}
              </div>
            </Card>
          )}
          <ActivityFeed resource="orders" id={row.id} />
        </aside>
      </div>
    </div>
  );
}
