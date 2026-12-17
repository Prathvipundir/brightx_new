'use client';

import Image from 'next/image';
import { useCallback, useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { AccountHeading } from '@/components/account/account-shell';
import { OrderStatusPill } from '@/components/account/order-ui';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/primitives';
import { errorMessage } from '@/lib/api/http';
import { listOrders, type OrderSummary } from '@/lib/api/orders';
import { formatDate, formatINR } from '@/lib/utils';

export function OrdersView() {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (next: number) => {
    setLoading(true);
    try {
      const result = await listOrders(next, 10);
      setOrders((current) => (next === 1 ? result.items : [...(current ?? []), ...result.items]));
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotal(result.total);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    listOrders(1, 10)
      .then((result) => {
        setOrders(result.items);
        setPage(result.page);
        setTotalPages(result.totalPages);
        setTotal(result.total);
      })
      .catch((err: unknown) => setError(errorMessage(err)));
  }, []);

  return (
    <div>
      <AccountHeading
        title="My orders"
        description={orders ? `${total} order${total === 1 ? '' : 's'}` : 'Your order history'}
      />

      {error && !orders && (
        <EmptyState
          icon={<Package className="size-6" />}
          title="Could not load your orders"
          description={error}
          action={<Button onClick={() => void load(1)}>Try again</Button>}
        />
      )}

      {!orders && !error && (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-40 rounded-[var(--radius-card)]" />
          ))}
        </div>
      )}

      {orders?.length === 0 && (
        <EmptyState
          icon={<Package className="size-6" />}
          title="No orders yet"
          description="When you place an order, you can track it and manage returns here."
          action={<ButtonLink href="/products">Start shopping</ButtonLink>}
        />
      )}

      {orders && orders.length > 0 && (
        <>
          <ul className="space-y-4">
            {orders.map((order) => (
              <li key={order.id} className="animate-fade-in bg-paper ring-line overflow-hidden rounded-[var(--radius-card)] ring-1">
                <div className="border-line flex flex-wrap items-center justify-between gap-4 border-b px-5 py-4 md:px-6">
                  <dl className="flex flex-wrap gap-x-8 gap-y-2 text-xs">
                    <div>
                      <dt className="text-muted">Order</dt>
                      <dd className="mt-0.5 font-medium">{order.number}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Placed</dt>
                      <dd className="mt-0.5">{formatDate(order.placedAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Total</dt>
                      <dd className="mt-0.5">{formatINR(order.grandTotal)}</dd>
                    </div>
                  </dl>
                  <OrderStatusPill status={order.status} />
                </div>
                <div className="flex flex-col gap-5 p-5 md:flex-row md:items-center md:p-6">
                  <div className="flex -space-x-3">
                    {order.items.map((line, index) => (
                      <div key={index} className="bg-sand ring-paper relative size-16 overflow-hidden rounded-xl ring-2">
                        {line.imageUrl && (
                          <Image src={line.imageUrl} alt={line.productName} fill sizes="64px" className="object-contain p-1" />
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{order.items.map((line) => line.productName).join(', ')}</p>
                    <p className="text-muted mt-1 text-xs">
                      {order.itemCount} item{order.itemCount === 1 ? '' : 's'}
                      {order.status === 'PENDING' && order.paymentMethod !== 'COD' && ' · Payment pending'}
                    </p>
                  </div>
                  <ButtonLink href={`/account/orders/${encodeURIComponent(order.number)}`} size="sm">
                    {order.status === 'PENDING' && order.paymentMethod !== 'COD' ? 'Pay now' : 'View details'}
                  </ButtonLink>
                </div>
              </li>
            ))}
          </ul>
          {page < totalPages && (
            <div className="mt-8 text-center">
              <Button variant="secondary" loading={loading} onClick={() => void load(page + 1)}>
                Show more orders
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
