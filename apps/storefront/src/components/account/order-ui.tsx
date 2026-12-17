'use client';

import { Check, CircleX, ClipboardCheck, Home, Package, RotateCcw, ShoppingBag, Truck } from 'lucide-react';
import { Pill } from '@/components/ui/primitives';
import { type OrderDetail, type OrderStatus, STATUS_LABELS, type TrackedOrder } from '@/lib/api/orders';
import { cn, formatDate } from '@/lib/utils';

const TONES: Record<OrderStatus, 'neutral' | 'success' | 'warning' | 'danger' | 'clay' | 'gold'> = {
  PENDING: 'warning',
  CONFIRMED: 'neutral',
  PROCESSING: 'neutral',
  PACKED: 'clay',
  PARTIALLY_SHIPPED: 'clay',
  SHIPPED: 'clay',
  OUT_FOR_DELIVERY: 'clay',
  DELIVERED: 'success',
  CANCELLED: 'danger',
  RETURNED: 'neutral',
};

export function OrderStatusPill({ status, label }: { status: OrderStatus; label?: string }) {
  return (
    <Pill tone={TONES[status] ?? 'neutral'}>
      <span className="size-1.5 rounded-full bg-current" />
      {label ?? STATUS_LABELS[status] ?? status}
    </Pill>
  );
}

const STEPS: { status: OrderStatus; label: string; icon: typeof ShoppingBag; also?: OrderStatus[] }[] = [
  { status: 'CONFIRMED', label: 'Confirmed', icon: ShoppingBag, also: ['PROCESSING'] },
  { status: 'PACKED', label: 'Packed', icon: ClipboardCheck },
  { status: 'SHIPPED', label: 'Shipped', icon: Truck, also: ['PARTIALLY_SHIPPED'] },
  { status: 'OUT_FOR_DELIVERY', label: 'Out for delivery', icon: Package },
  { status: 'DELIVERED', label: 'Delivered', icon: Home, also: ['RETURNED'] },
];

function stepIndex(status: OrderStatus): number {
  return STEPS.findIndex((step) => step.status === status || step.also?.includes(status));
}

/** Horizontal (desktop) / vertical (mobile) progress tracker. */
export function OrderProgress({ order }: { order: Pick<OrderDetail, 'status' | 'events'> | TrackedOrder }) {
  if (order.status === 'CANCELLED') {
    return (
      <div className="bg-danger-soft text-danger flex items-center gap-3 rounded-xl p-5 text-sm">
        <CircleX className="size-5 shrink-0" /> This order was cancelled. Any online payment is refunded to the original
        payment method.
      </div>
    );
  }
  if (order.status === 'PENDING') {
    return (
      <div className="bg-warning-soft text-warning flex items-center gap-3 rounded-xl p-5 text-sm">
        <ShoppingBag className="size-5 shrink-0" /> Waiting for payment. The order is confirmed as soon as it is paid.
      </div>
    );
  }
  const reached = stepIndex(order.status);
  return (
    <div>
      <ol className="relative grid gap-6 md:grid-cols-5 md:gap-0">
        {STEPS.map((step, index) => {
          const done = index <= reached;
          const current = index === reached;
          const Icon = step.icon;
          const event = [...order.events]
            .reverse()
            .find((item) => item.status === step.status || step.also?.includes(item.status as OrderStatus));
          return (
            <li key={step.status} className="relative flex gap-4 md:flex-col md:items-center md:gap-3 md:text-center">
              {index > 0 && (
                <span
                  className={cn(
                    'absolute top-[-24px] left-[17px] h-6 w-px md:top-[17px] md:left-[-50%] md:h-px md:w-full',
                    done ? 'bg-forest' : 'bg-line',
                  )}
                  aria-hidden
                />
              )}
              <span
                className={cn(
                  'relative z-10 grid size-9 shrink-0 place-items-center rounded-full ring-1 transition-colors',
                  done ? 'bg-forest text-ivory ring-forest' : 'bg-paper text-subtle ring-line',
                  current && 'ring-mint ring-4',
                )}
              >
                {done && !current ? <Check className="size-4" /> : <Icon className="size-4" />}
              </span>
              <div>
                <p className={cn('text-xs font-medium', done ? 'text-ink' : 'text-subtle')}>{step.label}</p>
                {event && done && (
                  <p className="text-muted mt-0.5 text-[11px]">
                    {formatDate(event.createdAt, { day: 'numeric', month: 'short' })}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {order.status === 'RETURNED' && (
        <p className="bg-sand text-ink-soft mt-6 flex items-center gap-2 rounded-xl p-4 text-sm">
          <RotateCcw className="size-4" /> This order was returned.
        </p>
      )}
    </div>
  );
}

/** Order events and courier scans, newest first. */
export function TrackingHistory({ order }: { order: Pick<OrderDetail, 'events' | 'shipments'> | TrackedOrder }) {
  const entries = [
    ...order.events.map((event) => ({ key: `e-${event.createdAt}-${event.status}`, title: event.label, detail: event.note, at: event.createdAt })),
    ...order.shipments.flatMap((shipment) =>
      shipment.events.map((event) => ({
        key: `s-${shipment.id}-${event.occurredAt}-${event.status}`,
        title: event.description,
        detail: event.location,
        at: event.occurredAt,
      })),
    ),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (!entries.length) return <p className="text-muted text-sm">No updates yet.</p>;
  return (
    <ol className="border-line relative space-y-6 border-l pl-6">
      {entries.map((entry, index) => (
        <li key={entry.key} className="relative">
          <span
            className={cn(
              'ring-ivory absolute top-1 -left-[29px] size-2.5 rounded-full ring-4',
              index === 0 ? 'bg-forest' : 'bg-line-strong',
            )}
          />
          <p className="text-sm font-medium">{entry.title}</p>
          <p className="text-muted mt-0.5 text-xs">
            {[entry.detail, formatDate(entry.at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </li>
      ))}
    </ol>
  );
}
