'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { use, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, CreditCard, FileText, HelpCircle, Package, RotateCcw, ShoppingBag, Truck } from 'lucide-react';
import { OrderProgress, OrderStatusPill, TrackingHistory } from '@/components/account/order-ui';
import { PaymentDialog } from '@/components/commerce/payment-dialog';
import { Button, ButtonLink } from '@/components/ui/button';
import { SelectField } from '@/components/ui/form';
import { EmptyState, Skeleton } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/interactive';
import { type PaymentSession, retryPayment } from '@/lib/api/account';
import { errorMessage } from '@/lib/api/http';
import {
  cancelOrder,
  getOrder,
  openInvoice,
  type OrderDetail,
  PAYMENT_LABELS,
  PAYMENT_STATUS_LABELS,
  returnableQuantity,
} from '@/lib/api/orders';
import type { PaymentOutcome } from '@/lib/payments';
import { useShop } from '@/lib/store';
import { formatDate, formatINR } from '@/lib/utils';

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Want to change the address',
  'Want to change items or quantity',
  'Found a better price',
  'Delivery is taking too long',
  'Other',
];

export function OrderDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const number = decodeURIComponent(id);
  const search = useSearchParams();
  const user = useShop((state) => state.user);
  const addToCart = useShop((state) => state.addToCart);
  const toast = useShop((state) => state.toast);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [reason, setReason] = useState(CANCEL_REASONS[0]!);
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState<PaymentSession | null>(null);

  const load = useCallback(async () => {
    try {
      setOrder(await getOrder(number));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [number]);

  useEffect(() => {
    if (!user) return;
    getOrder(number)
      .then((result) => {
        setOrder(result);
        setError(null);
      })
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [user, number]);

  const paymentDetails = useMemo(
    () => ({ storeName: 'BrightX', description: `Order ${number}`, name: user?.name, email: user?.email }),
    [number, user?.name, user?.email],
  );

  if (error && !order) {
    return (
      <EmptyState
        icon={<Package className="size-6" />}
        title="Order not found"
        description={error}
        action={<ButtonLink href="/account/orders">Back to my orders</ButtonLink>}
      />
    );
  }
  if (!order) return <Skeleton className="h-[600px] rounded-[var(--radius-card)]" />;

  const returnable = order.status === 'DELIVERED' && order.items.some((item) => returnableQuantity(order, item) > 0);

  async function cancel() {
    setBusy(true);
    try {
      setOrder(await cancelOrder(number, reason));
      setConfirmCancel(false);
      toast({ title: 'Order cancelled', description: 'Any online payment will be refunded to the original method.', tone: 'success' });
    } catch (err) {
      toast({ title: 'Could not cancel the order', description: errorMessage(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    setBusy(true);
    try {
      setPayment(await retryPayment(number));
    } catch (err) {
      toast({ title: 'Could not start the payment', description: errorMessage(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  function paymentDone(outcome: PaymentOutcome, message?: string) {
    setPayment(null);
    if (outcome === 'paid') toast({ title: 'Payment received', description: 'Your order is confirmed.', tone: 'success' });
    else if (outcome === 'failed') toast({ title: 'Payment failed', description: message ?? 'Please try again.', tone: 'error' });
    void load();
  }

  async function buyAgain() {
    let added = 0;
    for (const item of order!.items) if (await addToCart({ variantId: item.variantId, quantity: item.quantity })) added += 1;
    if (added) toast({ title: `${added} item${added === 1 ? '' : 's'} added to your cart`, tone: 'success', action: { label: 'View cart', href: '/cart' } });
  }

  const rows: [string, string, string?][] = [['Subtotal', formatINR(order.subtotal)]];
  if (order.discountTotal) rows.push([order.couponCode ? `Discount (${order.couponCode})` : 'Discount', `−${formatINR(order.discountTotal)}`, 'text-success']);
  if (order.pointsDiscount) rows.push([`Points (${order.pointsRedeemed})`, `−${formatINR(order.pointsDiscount)}`, 'text-success']);
  rows.push(['Shipping', order.shippingTotal ? formatINR(order.shippingTotal) : 'Free']);
  if (order.codFee) rows.push(['Cash on delivery fee', formatINR(order.codFee)]);
  if (order.giftWrapFee) rows.push(['Gift wrap', formatINR(order.giftWrapFee)]);
  if (order.refundedTotal) rows.push(['Refunded', `−${formatINR(order.refundedTotal)}`, 'text-success']);

  return (
    <div>
      <Link href="/account/orders" className="text-muted hover:text-ink mb-6 inline-flex items-center gap-1 text-sm">
        <ChevronLeft className="size-4" /> All orders
      </Link>

      {order.canPay && (
        <div className="bg-warning-soft text-warning mb-6 flex flex-col gap-4 rounded-[var(--radius-card)] p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm">
            <CreditCard className="size-4 shrink-0" />
            {search.get('payment') ? 'Payment was not completed.' : 'This order is waiting for payment.'} Unpaid orders are cancelled automatically after a while.
          </p>
          <Button loading={busy} onClick={() => void pay()}>
            Pay {formatINR(order.grandTotal)}
          </Button>
        </div>
      )}

      <div className="border-line mb-8 flex flex-wrap items-end justify-between gap-6 border-b pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-display-sm">Order {order.number}</h1>
            <OrderStatusPill status={order.status} label={order.statusLabel} />
          </div>
          <p className="text-muted mt-2 text-sm">
            Placed {formatDate(order.placedAt, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {order.invoices.map((invoice) => (
            <Button
              key={invoice.id}
              variant="secondary"
              size="sm"
              icon={<FileText className="size-3.5" />}
              onClick={() => void openInvoice(order.number, invoice.id).catch((err: unknown) => toast({ title: 'Could not open the invoice', description: errorMessage(err), tone: 'error' }))}
            >
              {invoice.type === 'CREDIT_NOTE' ? 'Credit note' : 'Invoice'}
            </Button>
          ))}
          {order.canCancel && (
            <Button variant="outline" size="sm" onClick={() => setConfirmCancel(true)}>
              Cancel order
            </Button>
          )}
          {returnable && (
            <ButtonLink href={`/returns?order=${encodeURIComponent(order.number)}`} variant="outline" size="sm">
              <RotateCcw className="size-3.5" /> Return items
            </ButtonLink>
          )}
        </div>
      </div>

      <section className="bg-paper ring-line rounded-[var(--radius-card)] p-6 ring-1 md:p-8">
        <OrderProgress order={order} />
        {order.shipments.map((shipment) => (
          <p key={shipment.id} className="text-muted mt-6 flex flex-wrap items-center gap-2 text-sm">
            <Truck className="size-4" /> {shipment.carrier} · AWB {shipment.awb}
            {shipment.eta && ` · Expected ${formatDate(shipment.eta, { day: 'numeric', month: 'short' })}`}
            {shipment.trackingUrl && (
              <a href={shipment.trackingUrl} target="_blank" rel="noreferrer" className="text-forest underline underline-offset-4">
                Track with courier
              </a>
            )}
          </p>
        ))}
        {order.cancelReason && <p className="text-muted mt-4 text-sm">Reason: {order.cancelReason}</p>}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="bg-paper ring-line rounded-[var(--radius-card)] p-6 ring-1 md:p-8">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="text-lg font-medium">Items</h2>
            <Button variant="ghost" size="sm" icon={<ShoppingBag className="size-3.5" />} onClick={() => void buyAgain()}>
              Buy again
            </Button>
          </div>
          <ul className="divide-line divide-y">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 py-4">
                <div className="bg-sand relative size-16 shrink-0 rounded-xl">
                  {item.imageUrl && <Image src={item.imageUrl} alt="" fill sizes="64px" className="rounded-xl object-contain p-1" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{item.productName}</p>
                  <p className="text-muted text-xs">
                    {item.variantTitle} · Qty {item.quantity}
                    {item.returnedQuantity > 0 && ` · ${item.returnedQuantity} returned`}
                  </p>
                </div>
                <p className="text-sm">{formatINR(item.total)}</p>
              </li>
            ))}
          </ul>
          <dl className="border-line mt-4 space-y-2 border-t pt-4 text-sm">
            {rows.map(([label, value, tone]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-muted">{label}</dt>
                <dd className={tone}>{value}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 pt-2 text-base font-medium">
              <dt>Total</dt>
              <dd>{formatINR(order.grandTotal)}</dd>
            </div>
            <p className="text-muted text-right text-xs">Includes GST of {formatINR(order.taxTotal)}</p>
          </dl>
        </section>

        <div className="space-y-6">
          <section className="bg-paper ring-line rounded-[var(--radius-card)] p-6 ring-1 text-sm">
            <h2 className="mb-3 text-lg font-medium">Delivery address</h2>
            <p>{order.shippingAddress.name}</p>
            <p className="text-muted">
              {order.shippingAddress.line1}
              {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ''}
              <br />
              {order.shippingAddress.city}, {order.shippingAddress.state} {order.shippingAddress.pincode}
              <br />
              {order.shippingAddress.phone}
            </p>
            <h2 className="mt-6 mb-2 text-lg font-medium">Payment</h2>
            <p>{PAYMENT_LABELS[order.paymentMethod] ?? order.paymentMethod}</p>
            <p className="text-muted">{PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus}</p>
            {order.refunds.map((refund) => (
              <p key={refund.number} className="text-muted mt-1">
                Refund {formatINR(refund.amount)} · {refund.status.toLowerCase()}
              </p>
            ))}
          </section>
          <section className="bg-paper ring-line rounded-[var(--radius-card)] p-6 ring-1">
            <h2 className="mb-4 text-lg font-medium">Updates</h2>
            <TrackingHistory order={order} />
          </section>
          <Link href="/contact" className="bg-mint-soft flex items-center gap-3 rounded-[var(--radius-card)] p-5 text-sm">
            <HelpCircle className="text-forest size-5" strokeWidth={1.5} /> Need help with this order?
          </Link>
        </div>
      </div>

      <Modal open={confirmCancel} onClose={() => !busy && setConfirmCancel(false)} title="Cancel this order?">
        <div className="space-y-5">
          <SelectField label="Reason" options={CANCEL_REASONS} value={reason} onChange={(event) => setReason(event.target.value)} />
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmCancel(false)}>
              Keep order
            </Button>
            <Button loading={busy} onClick={() => void cancel()}>
              Cancel order
            </Button>
          </div>
        </div>
      </Modal>

      <PaymentDialog session={payment} details={paymentDetails} onDone={paymentDone} />
    </div>
  );
}
