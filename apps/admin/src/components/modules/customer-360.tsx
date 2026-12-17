'use client';

import {
  Cake,
  Mail,
  MapPin,
  MessageSquarePlus,
  Phone,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { BarChart, BarList, ChartCard } from '@/components/charts/charts';
import { MiniTable } from '@/components/data/mini-table';
import { ActivityFeed, SummaryStrip } from '@/components/resource/resource-detail';
import { Button, IconButton } from '@/components/ui/button';
import { Textarea } from '@/components/ui/controls';
import {
  Avatar,
  Badge,
  Card,
  CardHeader,
  Meter,
  StatusBadge,
  Stars,
} from '@/components/ui/display';
import { Tabs } from '@/components/ui/overlay';
import { errorMessage } from '@/lib/api/client';
import { countsTowardsRevenue } from '@/lib/derived';
import { useAdmin } from '@/lib/store';
import { useActionCtx } from '@/lib/resources/ctx';
import { SOURCES } from '@/lib/resources/customers';
import { PAYMENT_METHODS } from '@/lib/resources/sales';
import type { Customer } from '@/lib/types';
import {
  cn,
  DAY,
  formatDate,
  formatMoney,
  formatMoneyCompact,
  formatNumber,
  formatPercent,
  NOW,
  sum,
  timeAgo,
} from '@/lib/utils';

const MONTHS = 12;

export function Customer360({ row }: { row: Customer }) {
  const ctx = useActionCtx();
  const [tab, setTab] = useState('orders');
  const [note, setNote] = useState('');
  const pointValue = useAdmin((state) => {
    const value = state.db.settings.loyalty?.pointValuePaise;
    return typeof value === 'number' ? value : null;
  });
  const ensureSettings = useAdmin((state) => state.ensureSettings);
  useEffect(() => {
    void ensureSettings();
  }, [ensureSettings]);
  const [saving, setSaving] = useState(false);
  const orders = ctx.db.orders.filter((o) => o.customerId === row.id);
  const valid = orders.filter(countsTowardsRevenue);
  const returns = ctx.db.returns.filter((r) => r.customerId === row.id);
  const reviews = ctx.db.reviews.filter((r) => r.customerId === row.id);
  const ledger = ctx.db.loyalty.filter((l) => l.customerId === row.id);
  const tier = ctx.get('loyalty-tiers', row.tierId);
  const tiers = [...ctx.db['loyalty-tiers']].sort((a, b) => a.minSpend - b.minSpend);
  const nextTier = tiers.find((t) => t.minSpend > row.totalSpent && t.minSpend > (tier?.minSpend ?? 0));
  const yearSpend = sum(
    valid.filter((o) => new Date(o.createdAt).getTime() > NOW.getTime() - 365 * DAY),
    (o) => o.total,
  );
  const lastOrderAt = valid.reduce((max, o) => (o.createdAt > max ? o.createdAt : max), '');
  const firstOrderAt = valid.reduce((min, o) => (!min || o.createdAt < min ? o.createdAt : min), '');
  const aov = row.ordersCount ? row.totalSpent / row.ordersCount : 0;
  const daysSince = lastOrderAt
    ? Math.floor((NOW.getTime() - new Date(lastOrderAt).getTime()) / DAY)
    : null;
  const returnRate = valid.length ? (returns.length / valid.length) * 100 : 0;

  // Monthly spend for the last 12 months (IST calendar months).
  const months = Array.from({ length: MONTHS }, (_, i) => {
    const d = new Date(NOW.getTime() + 330 * 60_000);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - (MONTHS - 1 - i));
    return {
      key: d.toISOString().slice(0, 7),
      label: d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }),
      year: d.getUTCFullYear(),
    };
  });
  const byMonth = new Map<string, number>();
  for (const o of valid) {
    const key = new Date(new Date(o.createdAt).getTime() + 330 * 60_000).toISOString().slice(0, 7);
    byMonth.set(key, (byMonth.get(key) ?? 0) + o.total);
  }
  const spendData = months.map((m) => ({
    label: m.label,
    value: byMonth.get(m.key) ?? 0,
    hint: `${m.label} ${m.year}`,
  }));

  // Category affinity.
  const categories = new Map<string, number>();
  for (const o of valid) {
    for (const line of o.lines) {
      const product = ctx.get('products', line.productId);
      const category = product ? ctx.get('categories', product.categoryId) : undefined;
      const top = category?.parentId ? ctx.get('categories', category.parentId) : category;
      if (top) categories.set(top.id, (categories.get(top.id) ?? 0) + line.price * line.quantity);
    }
  }
  const affinity = [...categories.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, value]) => ({
      id,
      label: ctx.get('categories', id)?.name ?? id,
      value,
      href: `/categories/${id}`,
    }));

  const methods = new Map<string, number>();
  for (const o of valid) methods.set(o.paymentMethod, (methods.get(o.paymentMethod) ?? 0) + 1);
  const favouriteMethod = [...methods.entries()].sort((a, b) => b[1] - a[1])[0];

  const addNote = async () => {
    if (!note.trim()) return;
    setSaving(true);
    try {
      await ctx.api(`/customers/${row.id}/notes`, { method: 'POST', body: { body: note.trim() } });
      await ctx.reload('customers', row.id);
      setNote('');
      ctx.toast({ title: 'Note added' });
    } catch (error) {
      ctx.toast({ title: 'Note not saved', description: errorMessage(error), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };
  const removeNote = async (id: string) => {
    try {
      await ctx.api(`/customers/${row.id}/notes/${id}`, { method: 'DELETE' });
      await ctx.reload('customers', row.id);
    } catch (error) {
      ctx.toast({ title: 'Note not deleted', description: errorMessage(error), tone: 'error' });
    }
  };

  const tabs = [
    { id: 'orders', label: 'Orders', count: orders.length },
    { id: 'returns', label: 'Returns', count: returns.length },
    { id: 'reviews', label: 'Reviews', count: reviews.length },
    { id: 'loyalty', label: 'Points history', count: ledger.length },
    { id: 'notes', label: 'Notes', count: row.notes.length },
  ];

  return (
    <div className="space-y-5">
      <SummaryStrip
        items={[
          {
            label: 'Lifetime value',
            value: formatMoney(row.totalSpent),
            hint: `${formatMoney(yearSpend)} in the last 12 months`,
          },
          {
            label: 'Orders',
            value: formatNumber(row.ordersCount),
            hint: `${formatMoney(aov)} average order`,
          },
          {
            label: 'Last order',
            value:
              daysSince === null
                ? 'Never'
                : daysSince === 0
                  ? 'Today'
                  : `${daysSince} day${daysSince === 1 ? '' : 's'} ago`,
            hint: firstOrderAt ? `First on ${formatDate(firstOrderAt)}` : undefined,
          },
          {
            label: 'Return rate',
            value: formatPercent(returnRate, 0),
            hint: `${returns.length} return${returns.length === 1 ? '' : 's'}`,
          },
        ]}
      />

      <div className="grid gap-5 xl:grid-cols-[20rem_minmax(0,1fr)]">
        {/* Profile column */}
        <aside className="space-y-5">
          <Card>
            <div className="flex flex-col items-center px-5 pt-6 pb-5 text-center">
              <Avatar name={row.name} size="xl" />
              <p className="text-fg mt-3 text-base font-semibold">{row.name}</p>
              <p className="text-fg-3 text-xs">Customer since {formatDate(row.createdAt)}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                <StatusBadge value={row.segment} />
                {tier && <Badge tone="accent">{tier.name} member</Badge>}
                {row.marketingOptIn ? (
                  <Badge tone="success">Subscribed</Badge>
                ) : (
                  <Badge>Unsubscribed</Badge>
                )}
              </div>
            </div>
            <div className="border-border space-y-2 border-t px-5 py-4 text-[13px]">
              <a
                href={`mailto:${row.email}`}
                className="text-fg-2 hover:text-fg flex items-center gap-2 break-all"
              >
                <Mail className="text-fg-3 size-3.5 shrink-0" />
                {row.email}
              </a>
              <a
                href={`tel:${row.phone.replace(/\s/g, '')}`}
                className="text-fg-2 hover:text-fg flex items-center gap-2"
              >
                <Phone className="text-fg-3 size-3.5 shrink-0" />
                {row.phone}
              </a>
              <p className="text-fg-2 flex items-center gap-2">
                <MapPin className="text-fg-3 size-3.5 shrink-0" />
                {row.city}, {row.state}
              </p>
              {row.birthday && (
                <p className="text-fg-2 flex items-center gap-2">
                  <Cake className="text-fg-3 size-3.5 shrink-0" />
                  {formatDate(row.birthday).replace(/,? \d{4}$/, '')}
                </p>
              )}
              <p className="text-fg-2 flex items-center gap-2">
                <Sparkles className="text-fg-3 size-3.5 shrink-0" />
                Found us via {SOURCES[row.source]}
              </p>
            </div>
            {row.tags.length > 0 && (
              <div className="border-border flex flex-wrap gap-1.5 border-t px-5 py-4">
                {row.tags.map((tag) => (
                  <Badge key={tag}>{tag}</Badge>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Loyalty"
              description={tier ? `${tier.name} · ${tier.earnRate} points per ₹100` : 'No tier yet'}
            />
            <div className="space-y-3 px-5 pb-5 text-[13px]">
              <div className="flex items-baseline justify-between">
                <span className="text-fg text-2xl font-semibold tracking-tight">
                  {formatNumber(row.points)}
                </span>
                <span className="text-fg-3 text-xs">
                  points{pointValue !== null && ` · worth ${formatMoney(row.points * pointValue)}`}
                </span>
              </div>
              {nextTier ? (
                <div>
                  <Meter
                    value={row.totalSpent}
                    max={nextTier.minSpend}
                    label={`Progress to ${nextTier.name}`}
                  />
                  <p className="text-fg-3 mt-1.5 text-xs">
                    {formatMoney(Math.max(0, nextTier.minSpend - row.totalSpent))} more lifetime
                    spend to reach {nextTier.name}
                  </p>
                </div>
              ) : (
                <p className="text-fg-3 text-xs">Top tier reached.</p>
              )}
              {tier && tier.perks.length > 0 && (
                <ul className="text-fg-2 space-y-1 text-xs">
                  {tier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-1.5">
                      <ShieldCheck className="text-success mt-px size-3.5 shrink-0" />
                      {perk}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Addresses" description={`${row.addresses.length} saved`} />
            <ul className="divide-border border-border divide-y border-t">
              {row.addresses.length === 0 && (
                <li className="text-fg-3 px-5 py-4 text-[13px]">
                  No saved addresses. Use “Add address” from the menu.
                </li>
              )}
              {row.addresses.map((address, index) => (
                <li key={index} className="px-5 py-3 text-[13px]">
                  <p className="text-fg flex items-center gap-2 font-medium">
                    {address.label}
                    {index === 0 && <Badge tone="info">Default</Badge>}
                  </p>
                  <p className="text-fg-2 mt-0.5 leading-relaxed">
                    {address.line1}, {address.city}, {address.state} {address.pincode}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        </aside>

        {/* Main column */}
        <div className="min-w-0 space-y-5">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <ChartCard
              title="Spend by month"
              description="Last 12 months, excluding cancelled orders"
              table={{
                columns: ['Month', 'Spend'],
                rows: spendData.map((d) => [d.hint, formatMoney(d.value)]),
              }}
            >
              <BarChart data={spendData} format={formatMoneyCompact} height={200} />
            </ChartCard>
            <ChartCard
              title="Buys most from"
              description="Share of lifetime spend"
              table={{
                columns: ['Category', 'Spend'],
                rows: affinity.map((a) => [a.label, formatMoney(a.value)]),
              }}
            >
              {affinity.length ? (
                <BarList items={affinity} format={formatMoneyCompact} max={5} />
              ) : (
                <p className="text-fg-3 text-[13px]">No purchases yet.</p>
              )}
              {favouriteMethod && (
                <p className="text-fg-2 border-border mt-4 border-t pt-3 text-xs">
                  Usually pays by{' '}
                  <span className="text-fg font-medium">
                    {PAYMENT_METHODS[favouriteMethod[0] as keyof typeof PAYMENT_METHODS]}
                  </span>{' '}
                  ({favouriteMethod[1]} of {valid.length} orders)
                </p>
              )}
            </ChartCard>
          </div>

          <div>
            <Tabs tabs={tabs} value={tab} onChange={setTab} className="mb-4" />
            <Card className="overflow-hidden">
              {tab === 'orders' && (
                <MiniTable
                  rows={orders}
                  href={(o) => `/orders/${o.id}`}
                  empty="No orders yet."
                  columns={[
                    { header: 'Order', cell: (o) => <span className="font-medium">{o.id}</span> },
                    { header: 'Date', cell: (o) => formatDate(o.createdAt) },
                    {
                      header: 'Items',
                      align: 'right',
                      cell: (o) => sum(o.lines, (l) => l.quantity),
                    },
                    { header: 'Total', align: 'right', cell: (o) => formatMoney(o.total) },
                    { header: 'Payment', cell: (o) => <StatusBadge value={o.paymentStatus} /> },
                    { header: 'Status', cell: (o) => <StatusBadge value={o.status} /> },
                  ]}
                />
              )}
              {tab === 'returns' && (
                <MiniTable
                  rows={returns}
                  href={(r) => `/returns/${r.id}`}
                  empty="No returns."
                  columns={[
                    { header: 'Return', cell: (r) => <span className="font-medium">{r.id}</span> },
                    { header: 'Order', cell: (r) => r.orderId },
                    { header: 'Reason', cell: (r) => r.reason },
                    { header: 'Refund', align: 'right', cell: (r) => formatMoney(r.refundAmount) },
                    { header: 'Status', cell: (r) => <StatusBadge value={r.status} /> },
                  ]}
                />
              )}
              {tab === 'reviews' && (
                <MiniTable
                  rows={reviews}
                  href={(r) => `/reviews/${r.id}`}
                  empty="No reviews written."
                  columns={[
                    { header: 'Rating', cell: (r) => <Stars rating={r.rating} /> },
                    {
                      header: 'Review',
                      cell: (r) => <span className="font-medium">{r.title}</span>,
                    },
                    { header: 'Product', cell: (r) => ctx.get('products', r.productId)?.name },
                    { header: 'Status', cell: (r) => <StatusBadge value={r.status} /> },
                  ]}
                />
              )}
              {tab === 'loyalty' && (
                <MiniTable
                  rows={ledger}
                  href={(l) => `/loyalty/${l.id}`}
                  empty="No points activity."
                  columns={[
                    { header: 'Date', cell: (l) => formatDate(l.createdAt) },
                    { header: 'Reason', cell: (l) => l.reason },
                    { header: 'Type', cell: (l) => <Badge>{l.type}</Badge> },
                    {
                      header: 'Points',
                      align: 'right',
                      cell: (l) => (
                        <span className={cn(l.points > 0 ? 'text-success' : 'text-fg-2')}>
                          {l.points > 0 ? `+${formatNumber(l.points)}` : formatNumber(l.points)}
                        </span>
                      ),
                    },
                  ]}
                />
              )}
              {tab === 'notes' && (
                <div className="p-5">
                  <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={3}
                    placeholder="Add a note about this customer (staff only)…"
                    aria-label="New note"
                  />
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
                  <ul className="mt-4 space-y-3">
                    {row.notes.length === 0 && (
                      <li className="text-fg-3 text-[13px]">No notes yet.</li>
                    )}
                    {row.notes.map((n) => (
                      <li
                        key={n.id}
                        className="bg-warning-soft/40 border-warning/25 group flex gap-3 rounded-lg border px-3.5 py-2.5 text-[13px]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-fg whitespace-pre-line">{n.text}</p>
                          <p className="text-fg-3 mt-1 text-xs">
                            {n.by} · {timeAgo(n.at)}
                          </p>
                        </div>
                        <IconButton
                          size="sm"
                          label="Delete note"
                          onClick={() => void removeNote(n.id)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                        >
                          <Trash2 />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>
          <ActivityFeed resource="customers" id={row.id} />
        </div>
      </div>
    </div>
  );
}
