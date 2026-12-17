'use client';

import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { PackageSearch, Truck } from 'lucide-react';
import { OrderProgress, OrderStatusPill, TrackingHistory } from '@/components/account/order-ui';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/form';
import { ApiError, errorMessage } from '@/lib/api/http';
import { trackOrder, type TrackedOrder } from '@/lib/api/orders';
import { useShop } from '@/lib/store';
import { formatDate } from '@/lib/utils';

export function TrackOrder() {
  const params = useSearchParams();
  const user = useShop((state) => state.user);
  const [number, setNumber] = useState(params.get('order') ?? '');
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TrackedOrder | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problems: Record<string, string> = {};
    const mail = email.trim() || user?.email || '';
    if (number.trim().replace(/^#/, '').length < 4) problems.number = 'Enter your order number, e.g. BX-100001.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) problems.email = 'Enter the email used for the order.';
    setErrors(problems);
    setResult(null);
    setNotFound(null);
    if (Object.keys(problems).length) return;
    setLoading(true);
    try {
      setResult(await trackOrder(number.replace(/^#/, ''), mail));
    } catch (error) {
      setNotFound(
        error instanceof ApiError && error.status === 404
          ? 'We couldn’t find an order with that number and email. Check both and try again.'
          : errorMessage(error),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[400px_1fr]">
      <form
        onSubmit={(event) => void submit(event)}
        noValidate
        className="bg-paper ring-line h-fit space-y-5 rounded-[var(--radius-card)] p-6 ring-1 md:p-8"
      >
        <PackageSearch className="text-forest size-7" strokeWidth={1.5} />
        <TextField
          label="Order number"
          placeholder="BX-100001"
          value={number}
          onChange={(event) => setNumber(event.target.value.toUpperCase())}
          error={errors.number}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder={user?.email ?? 'you@example.com'}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <Button type="submit" className="w-full" loading={loading}>
          Track order
        </Button>
        {notFound && (
          <p className="text-danger text-sm" role="alert">
            {notFound}
          </p>
        )}
      </form>

      <div aria-live="polite">
        {result ? (
          <div className="animate-fade-in space-y-6">
            <div className="bg-paper ring-line rounded-[var(--radius-card)] p-6 ring-1 md:p-8">
              <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-muted text-xs">Order</p>
                  <p className="font-display text-3xl">{result.number}</p>
                  <p className="text-muted mt-1 text-xs">Placed {formatDate(result.placedAt)}</p>
                </div>
                <OrderStatusPill status={result.status} label={result.statusLabel} />
              </div>
              <OrderProgress order={result} />
              {result.shipments.map((shipment) => (
                <p key={shipment.id} className="text-muted mt-6 flex flex-wrap items-center gap-2 text-sm">
                  <Truck className="size-4" /> {shipment.carrier} · AWB {shipment.awb}
                  {shipment.trackingUrl && (
                    <a href={shipment.trackingUrl} target="_blank" rel="noreferrer" className="text-forest underline underline-offset-4">
                      Track with courier
                    </a>
                  )}
                </p>
              ))}
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              <div className="bg-paper ring-line rounded-[var(--radius-card)] p-6 ring-1">
                <h2 className="mb-4 font-medium">Items</h2>
                <ul className="space-y-3">
                  {result.items.map((item, index) => (
                    <li key={index} className="flex items-center gap-3">
                      <div className="bg-sand relative size-12 shrink-0 rounded-lg">
                        {item.imageUrl && <Image src={item.imageUrl} alt="" fill sizes="48px" className="rounded-lg object-contain p-1" />}
                      </div>
                      <p className="text-sm">
                        {item.productName}
                        <span className="text-muted block text-xs">
                          {item.variantTitle} · Qty {item.quantity}
                        </span>
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="bg-paper ring-line rounded-[var(--radius-card)] p-6 ring-1">
                <h2 className="mb-4 font-medium">Updates</h2>
                <TrackingHistory order={result} />
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-mint-soft/60 grid h-full min-h-60 place-items-center rounded-[var(--radius-card)] p-8 text-center">
            <p className="text-muted max-w-sm text-sm">
              Your order number is in your confirmation email and in My Orders.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
