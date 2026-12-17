'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Award, Heart, MapPin, Package, RotateCcw, User } from 'lucide-react';
import { OrderStatusPill } from '@/components/account/order-ui';
import { ProductRail } from '@/components/product/product-rail';
import { ButtonLink } from '@/components/ui/button';
import { SectionHeading, Skeleton } from '@/components/ui/primitives';
import { useProductList } from '@/lib/api/browser';
import { listOrders, type OrderSummary } from '@/lib/api/orders';
import { api, useShop } from '@/lib/store';
import { formatDate, formatINR } from '@/lib/utils';

export function AccountDashboard() {
  const user = useShop((state) => state.user)!;
  const wishlist = useShop((state) => state.wishlist);
  const [orders, setOrders] = useState<{ items: OrderSummary[]; total: number } | null>(null);
  const [points, setPoints] = useState<{ balance: number; tier: string | null } | null>(null);
  const suggestions = useProductList({ tag: 'bestseller', pageSize: 8 });

  useEffect(() => {
    listOrders(1, 3)
      .then((result) => setOrders({ items: result.items, total: result.total }))
      .catch(() => setOrders({ items: [], total: 0 }));
    api<{ balance: number; tier: { name: string } | null }>('/loyalty/me')
      .then((mine) => setPoints({ balance: mine.balance, tier: mine.tier?.name ?? null }))
      .catch(() => setPoints(null));
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const shortcuts = [
    { label: 'Orders', value: orders?.total ?? '–', href: '/account/orders', icon: Package },
    { label: 'Reward points', value: points ? points.balance.toLocaleString('en-IN') : '–', href: '/account/rewards', icon: Award },
    { label: 'Wishlist', value: wishlist.length, href: '/wishlist', icon: Heart },
    { label: 'Addresses', value: 'Manage', href: '/account/addresses', icon: MapPin },
  ];

  return (
    <div>
      <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
        <div>
          {points?.tier && <p className="text-eyebrow text-muted uppercase">{points.tier} member</p>}
          <h1 className="font-display text-display-md mt-3">
            {greeting}, {user.name.split(' ')[0]}
          </h1>
        </div>
        <ButtonLink href="/products" variant="outline">
          Continue shopping
        </ButtonLink>
      </div>

      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {shortcuts.map(({ label, value, href, icon: Icon }) => (
          <li key={label}>
            <Link
              href={href}
              className="group bg-paper ring-line hover:ring-forest flex h-full flex-col rounded-[var(--radius-card)] p-5 ring-1 transition-shadow"
            >
              <span className="flex items-center justify-between">
                <Icon className="text-forest size-5" strokeWidth={1.5} />
                <ArrowUpRight className="text-subtle size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
              <span className="font-display mt-6 text-3xl">{value}</span>
              <span className="text-muted mt-1 text-xs">{label}</span>
            </Link>
          </li>
        ))}
      </ul>

      <section className="mt-12">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-2xl">Recent orders</h2>
          {orders && orders.total > 0 && (
            <Link href="/account/orders" className="text-forest text-sm underline underline-offset-4">
              View all
            </Link>
          )}
        </div>
        {!orders ? (
          <Skeleton className="h-32 rounded-[var(--radius-card)]" />
        ) : orders.items.length === 0 ? (
          <p className="bg-paper ring-line text-muted rounded-[var(--radius-card)] p-8 text-center text-sm ring-1">
            You haven’t placed an order yet.
          </p>
        ) : (
          <ul className="space-y-3">
            {orders.items.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/account/orders/${encodeURIComponent(order.number)}`}
                  className="bg-paper ring-line hover:ring-forest flex items-center gap-4 rounded-[var(--radius-card)] p-4 ring-1 transition-shadow"
                >
                  <div className="bg-sand relative size-14 shrink-0 rounded-xl">
                    {order.items[0]?.imageUrl && (
                      <Image src={order.items[0].imageUrl} alt="" fill sizes="56px" className="rounded-xl object-contain p-1" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{order.number}</p>
                    <p className="text-muted text-xs">
                      {formatDate(order.placedAt)} · {formatINR(order.grandTotal)}
                    </p>
                  </div>
                  <OrderStatusPill status={order.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link href="/returns" className="bg-mint-soft flex items-center gap-3 rounded-[var(--radius-card)] p-5 text-sm">
          <RotateCcw className="text-forest size-5" strokeWidth={1.5} /> Returns & refunds
        </Link>
        <Link href="/account/profile" className="bg-sky-soft flex items-center gap-3 rounded-[var(--radius-card)] p-5 text-sm">
          <User className="text-sky size-5" strokeWidth={1.5} /> Profile & preferences
        </Link>
      </div>

      {suggestions && suggestions.length > 0 && (
        <section className="mt-14">
          <SectionHeading eyebrow="Restock" title="Customer favourites" />
          <ProductRail products={suggestions} />
        </section>
      )}
    </div>
  );
}
