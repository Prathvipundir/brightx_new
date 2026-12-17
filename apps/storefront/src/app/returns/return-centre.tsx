'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { CircleCheck, PackageX } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/button';
import { RadioCard, SelectField, TextArea } from '@/components/ui/form';
import { QuantityStepper, useHydrated } from '@/components/ui/interactive';
import { EmptyState, Pill, Skeleton } from '@/components/ui/primitives';
import { errorMessage } from '@/lib/api/http';
import {
  getOrder,
  listOrders,
  listReturns,
  type OrderDetail,
  type OrderSummary,
  requestReturn,
  returnableQuantity,
  returnDeadline,
  type ReturnSummary,
  withdrawReturn,
} from '@/lib/api/orders';
import { useShop } from '@/lib/store';
import { cn, formatDate, formatINR } from '@/lib/utils';

const RETURN_STATUS: Record<string, { label: string; tone: 'warning' | 'clay' | 'success' | 'danger' | 'neutral' }> = {
  REQUESTED: { label: 'Requested', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'clay' },
  IN_TRANSIT: { label: 'On its way back', tone: 'clay' },
  RECEIVED: { label: 'Received', tone: 'clay' },
  REFUNDED: { label: 'Refunded', tone: 'success' },
  REJECTED: { label: 'Not approved', tone: 'danger' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

export function ReturnCentre({ reasons, returnWindowDays }: { reasons: string[]; returnWindowDays: number }) {
  const params = useSearchParams();
  const hydrated = useHydrated();
  const user = useShop((state) => state.user);
  const toast = useShop((state) => state.toast);

  const [delivered, setDelivered] = useState<OrderSummary[] | null>(null);
  const [returns, setReturns] = useState<ReturnSummary[]>([]);
  const [orderNumber, setOrderNumber] = useState(params.get('order') ?? '');
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [now, setNow] = useState(0);
  const [reason, setReason] = useState('');
  const [resolution, setResolution] = useState<'REFUND' | 'STORE_CREDIT'>('REFUND');
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<ReturnSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const loadLists = useCallback(async () => {
    try {
      const [orders, existing] = await Promise.all([listOrders(1, 50), listReturns()]);
      setDelivered(orders.items.filter((item) => item.status === 'DELIVERED'));
      setReturns(existing);
    } catch (error) {
      toast({ title: 'Could not load your orders', description: errorMessage(error), tone: 'error' });
      setDelivered([]);
    }
  }, [toast]);

  useEffect(() => {
    if (!user) return;
    Promise.all([listOrders(1, 50), listReturns()])
      .then(([orders, existing]) => {
        setDelivered(orders.items.filter((item) => item.status === 'DELIVERED'));
        setReturns(existing);
      })
      .catch((error: unknown) => {
        toast({ title: 'Could not load your orders', description: errorMessage(error), tone: 'error' });
        setDelivered([]);
      });
  }, [user, toast]);

  // A different order was chosen: clear the previous one while it loads.
  const [shownFor, setShownFor] = useState(orderNumber);
  if (shownFor !== orderNumber) {
    setShownFor(orderNumber);
    setOrder(null);
    setQuantities({});
  }

  useEffect(() => {
    if (!user || !orderNumber) return;
    let current = true;
    getOrder(orderNumber)
      .then((result) => {
        if (!current) return;
        setOrder(result);
        setNow(Date.now());
      })
      .catch((error: unknown) => toast({ title: 'Could not load the order', description: errorMessage(error), tone: 'error' }));
    return () => {
      current = false;
    };
  }, [user, orderNumber, toast]);

  if (!hydrated) return <Skeleton className="mt-8 h-64 rounded-[var(--radius-card)]" />;

  if (!user) {
    return (
      <div className="bg-paper ring-line mt-8 rounded-[var(--radius-card)] p-8 ring-1">
        <p className="font-display text-2xl">Sign in to start a return</p>
        <p className="text-muted mt-2 text-sm">We’ll show your delivered orders so you can choose what to send back.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href="/login?next=/returns">Sign in</ButtonLink>
          <ButtonLink href="/track-order" variant="secondary">
            Track an order
          </ButtonLink>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="animate-fade-in bg-paper ring-line mt-8 rounded-[var(--radius-card)] p-8 text-center ring-1">
        <CircleCheck className="text-success mx-auto size-12" strokeWidth={1.25} />
        <p className="font-display mt-4 text-3xl">Return requested</p>
        <p className="text-muted mx-auto mt-3 max-w-md text-sm">
          Your return {submitted.number} has been received. We will review it and keep you updated by email.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button
            variant="secondary"
            onClick={() => {
              setSubmitted(null);
              setOrderNumber('');
              void loadLists();
            }}
          >
            Return something else
          </Button>
          <ButtonLink href="/account/orders">My orders</ButtonLink>
        </div>
      </div>
    );
  }

  const deadline = order ? returnDeadline(order, returnWindowDays) : null;
  const windowOpen = Boolean(deadline && deadline.getTime() > now);
  const items = order?.items.filter((item) => returnableQuantity(order, item) > 0) ?? [];
  const chosen = Object.entries(quantities).filter(([, quantity]) => quantity > 0);
  const estimate = order
    ? chosen.reduce((sum, [id, quantity]) => {
        const item = order.items.find((line) => line.id === id);
        return sum + (item ? (item.total / item.quantity) * quantity : 0);
      }, 0)
    : 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!order) next.order = 'Choose an order.';
    if (!chosen.length) next.items = 'Choose at least one item.';
    if (!reason) next.reason = 'Tell us why you are returning it.';
    setErrors(next);
    if (Object.keys(next).length || !order) return;
    setLoading(true);
    try {
      const created = await requestReturn({
        orderNumber: order.number,
        items: chosen.map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
        reason,
        resolution,
        comment: comment.trim() || undefined,
      });
      setSubmitted(created);
      setReason('');
      setComment('');
    } catch (error) {
      toast({ title: 'Could not request the return', description: errorMessage(error), tone: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-8 space-y-10">
      {delivered === null ? (
        <Skeleton className="h-40 rounded-[var(--radius-card)]" />
      ) : delivered.length === 0 ? (
        <EmptyState
          icon={<PackageX className="size-6" />}
          title="No delivered orders yet"
          description="Returns can be requested once an order has been delivered."
          action={<ButtonLink href="/account/orders">View my orders</ButtonLink>}
        />
      ) : (
        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-6">
          <SelectField
            label="Order"
            placeholder="Choose a delivered order"
            options={delivered.map((item) => ({
              value: item.number,
              label: `${item.number} · ${formatDate(item.placedAt)} · ${formatINR(item.grandTotal)}`,
            }))}
            value={orderNumber}
            onChange={(event) => setOrderNumber(event.target.value)}
            error={errors.order}
          />

          {orderNumber && !order && <Skeleton className="h-32 rounded-[var(--radius-card)]" />}

          {order && !windowOpen && (
            <p className="bg-warning-soft text-warning rounded-xl p-4 text-sm">
              The return window for this order has closed. Please{' '}
              <Link href="/contact" className="underline">
                contact customer care
              </Link>{' '}
              if something is wrong with it.
            </p>
          )}

          {order && windowOpen && (
            <>
              <p className="text-muted text-sm">Returns for this order are open until {formatDate(deadline!.toISOString())}.</p>
              {items.length === 0 ? (
                <p className="text-muted text-sm">Every item in this order has already been returned or has a return in progress.</p>
              ) : (
                <fieldset>
                  <legend className="text-ink-soft mb-3 text-xs font-medium tracking-wide">Items to return</legend>
                  <ul className="space-y-3">
                    {items.map((item) => {
                      const max = returnableQuantity(order, item);
                      const quantity = quantities[item.id] ?? 0;
                      return (
                        <li
                          key={item.id}
                          className={cn(
                            'bg-paper flex items-center gap-4 rounded-2xl p-4 ring-1 transition-shadow',
                            quantity > 0 ? 'ring-forest ring-2' : 'ring-line',
                          )}
                        >
                          <div className="bg-sand relative size-14 shrink-0 rounded-xl">
                            {item.imageUrl && <Image src={item.imageUrl} alt="" fill sizes="56px" className="rounded-xl object-contain p-1" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm">{item.productName}</p>
                            <p className="text-muted text-xs">
                              {item.variantTitle} · up to {max}
                            </p>
                          </div>
                          <QuantityStepper
                            size="sm"
                            min={0}
                            value={quantity}
                            max={max}
                            onChange={(value) => setQuantities({ ...quantities, [item.id]: value })}
                          />
                        </li>
                      );
                    })}
                  </ul>
                  {errors.items && <p className="text-danger mt-2 text-xs">{errors.items}</p>}
                </fieldset>
              )}

              {items.length > 0 && (
                <>
                  <SelectField
                    label="Reason"
                    placeholder="Choose a reason"
                    options={reasons}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    error={errors.reason}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <RadioCard
                      name="resolution"
                      value="REFUND"
                      checked={resolution === 'REFUND'}
                      onChange={() => setResolution('REFUND')}
                      title="Refund to original payment"
                      description="Cash on delivery orders are refunded to your bank account."
                    />
                    <RadioCard
                      name="resolution"
                      value="STORE_CREDIT"
                      checked={resolution === 'STORE_CREDIT'}
                      onChange={() => setResolution('STORE_CREDIT')}
                      title="Store credit"
                      description="Use it on your next order."
                    />
                  </div>
                  <TextArea
                    label="Anything else we should know?"
                    optional
                    maxLength={1000}
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <p className="text-muted text-sm">
                      {chosen.length ? `Estimated refund: ${formatINR(Math.round(estimate))}` : 'Choose the items to return.'}
                    </p>
                    <Button type="submit" loading={loading}>
                      Request return
                    </Button>
                  </div>
                </>
              )}
            </>
          )}
        </form>
      )}

      {returns.length > 0 && (
        <section>
          <h3 className="font-display mb-4 text-2xl">Your returns</h3>
          <ul className="space-y-3">
            {returns.map((item) => {
              const status = RETURN_STATUS[item.status] ?? { label: item.status, tone: 'neutral' as const };
              return (
                <li key={item.id} className="bg-paper ring-line flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 ring-1">
                  <div>
                    <p className="text-sm font-medium">{item.number}</p>
                    <p className="text-muted text-xs">
                      {formatDate(item.createdAt)} · {item.reason}
                      {item.refundAmount > 0 && ` · ${formatINR(item.refundAmount)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Pill tone={status.tone}>{status.label}</Pill>
                    {item.status === 'REQUESTED' && (
                      <button
                        type="button"
                        className="text-muted hover:text-ink text-xs underline underline-offset-4"
                        onClick={() =>
                          void withdrawReturn(item.number)
                            .then(loadLists)
                            .catch((error: unknown) => toast({ title: 'Could not withdraw', description: errorMessage(error), tone: 'error' }))
                        }
                      >
                        Withdraw
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
