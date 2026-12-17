'use client';

import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Check, Mail, Package } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/primitives';
import { useHydrated } from '@/components/ui/interactive';
import { errorMessage } from '@/lib/api/http';
import { getOrder, type OrderDetail, PAYMENT_LABELS } from '@/lib/api/orders';
import { useShop } from '@/lib/store';
import { formatINR } from '@/lib/utils';

export function OrderConfirmation() {
  const params = useSearchParams();
  const hydrated = useHydrated();
  const number = params.get('order');
  const user = useShop((state) => state.user);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !number) return;
    getOrder(number)
      .then(setOrder)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [user, number]);

  if (!hydrated || (user && number && !order && !error)) return <Skeleton className="h-[480px] rounded-[var(--radius-card)]" />;
  if (!user || !number || !order) {
    return (
      <EmptyState
        icon={<Package className="size-6" />}
        title="Order not found"
        description={error ?? 'Sign in to see your order, or track it with your order number and email.'}
        action={<ButtonLink href="/track-order">Track an order</ButtonLink>}
      />
    );
  }

  const paid = order.paymentMethod === 'COD' || order.paymentStatus === 'PAID';

  return (
    <div className="text-center">
      <div className="animate-scale-in bg-forest text-ivory mx-auto grid size-20 place-items-center rounded-full">
        <Check className="size-9" strokeWidth={1.5} />
      </div>
      <p className="animate-fade-up text-eyebrow text-muted mt-8 uppercase">Order {order.number}</p>
      <h1 className="animate-fade-up font-display text-display-lg mt-4 [animation-delay:100ms]">
        {paid ? 'Thank you for your order.' : 'Your order is saved.'}
      </h1>
      <p className="animate-fade-up text-muted mx-auto mt-5 max-w-lg text-[15px] leading-7 [animation-delay:200ms]">
        {paid ? (
          <>
            We’ve sent a confirmation to <span className="text-ink">{order.email}</span>. We’ll let you know as soon as it
            ships.
          </>
        ) : (
          'Payment has not been completed yet. You can pay for it from your order page.'
        )}
      </p>

      <div className="animate-fade-up bg-paper ring-line mt-12 rounded-[var(--radius-card)] p-6 text-left ring-1 [animation-delay:300ms] md:p-10">
        <ul className="divide-line divide-y">
          {order.items.map((line) => (
            <li key={line.id} className="flex items-center gap-4 py-4 first:pt-0">
              <div className="bg-sand relative size-16 shrink-0 rounded-xl">
                {line.imageUrl && <Image src={line.imageUrl} alt="" fill sizes="64px" className="rounded-xl object-contain p-1" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{line.productName}</p>
                <p className="text-muted text-xs">
                  {line.variantTitle} · Qty {line.quantity}
                </p>
              </div>
              <p className="text-sm">{formatINR(line.total)}</p>
            </li>
          ))}
        </ul>
        <div className="border-line mt-6 grid gap-6 border-t pt-6 text-sm sm:grid-cols-3">
          <div>
            <p className="text-muted text-xs tracking-[0.12em] uppercase">Delivering to</p>
            <p className="mt-2">{order.shippingAddress.name}</p>
            <p className="text-muted">
              {order.shippingAddress.city}, {order.shippingAddress.pincode}
            </p>
          </div>
          <div>
            <p className="text-muted text-xs tracking-[0.12em] uppercase">Payment</p>
            <p className="mt-2">{PAYMENT_LABELS[order.paymentMethod] ?? order.paymentMethod}</p>
          </div>
          <div>
            <p className="text-muted text-xs tracking-[0.12em] uppercase">{order.paymentMethod === 'COD' ? 'To pay on delivery' : 'Total'}</p>
            <p className="font-display mt-2 text-2xl">{formatINR(order.grandTotal)}</p>
          </div>
        </div>
      </div>

      <div className="bg-mint-soft mt-8 flex gap-4 rounded-[var(--radius-card)] p-5 text-left">
        <Mail className="text-forest size-5 shrink-0" strokeWidth={1.5} />
        <p className="text-ink-soft text-sm">
          Tracking updates will be sent to you as your order moves.
          {order.pointsEarned > 0 && ` You will earn ${order.pointsEarned.toLocaleString('en-IN')} reward points once it is delivered.`}
        </p>
      </div>

      <div className="mt-10 flex flex-wrap justify-center gap-3">
        <ButtonLink href={`/account/orders/${encodeURIComponent(order.number)}`}>
          {paid ? 'View order' : 'Pay now'}
        </ButtonLink>
        <ButtonLink href="/products" variant="secondary">
          Continue shopping
        </ButtonLink>
      </div>
    </div>
  );
}
