'use client';

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CircleDollarSign,
  ClipboardList,
  Info,
  PackageX,
  PlugZap,
  RotateCcw,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import {
  ChartCard,
  Legend,
  LineChart,
  SegmentedBar,
  SERIES,
  Sparkline,
} from '@/components/charts/charts';
import { MiniTable } from '@/components/data/mini-table';
import { PageHeader } from '@/components/resource/page-header';
import { SegmentedControl } from '@/components/ui/controls';
import { Card, CardHeader, Skeleton, StatusBadge, Thumb } from '@/components/ui/display';
import { map } from '@/lib/api/adapters';
import { rupees, type Paged } from '@/lib/api/client';
import {
  align,
  dayKeys,
  rangeQuery,
  useApi,
  type DashboardReport,
  type SalesReport,
  type TopProduct,
} from '@/lib/api/reports';
import { CHANNELS, PAYMENT_METHODS } from '@/lib/resources/sales';
import { useCollection, useCurrentUser, useEnsure } from '@/lib/store';
import {
  cn,
  formatMoney,
  formatMoneyCompact,
  formatNumber,
  formatPercent,
  timeAgo,
} from '@/lib/utils';

type Range = '7' | '30' | '90';
const RANGES: { value: Range; label: string }[] = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
];

function Delta({ value, invert }: { value: number | null; invert?: boolean }) {
  if (value === null) return <span className="text-fg-3 text-xs">no prior data</span>;
  const up = value >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 text-xs font-medium',
        good ? 'text-success' : 'text-danger',
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {formatPercent(Math.abs(value))}
      <span className="sr-only">{up ? 'increase' : 'decrease'}</span>
    </span>
  );
}

function Kpi({
  label,
  value,
  change,
  trend,
  hint,
  invert,
}: {
  label: string;
  value: string;
  change: number | null;
  trend?: number[];
  hint: string;
  invert?: boolean;
}) {
  return (
    <Card className="flex flex-col p-4">
      <p className="text-fg-2 text-xs font-medium">{label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        <p className="text-fg text-2xl font-semibold tracking-tight">{value}</p>
        <Delta value={change} invert={invert} />
      </div>
      <p className="text-fg-3 mt-0.5 text-xs">{hint}</p>
      {trend && <Sparkline values={trend} className="mt-3" label={`${label} trend`} />}
    </Card>
  );
}

function Queue({
  icon,
  label,
  count,
  href,
  tone,
  detail,
}: {
  icon: ReactNode;
  label: string;
  count: number;
  href: string;
  tone: 'warning' | 'danger' | 'info' | 'accent';
  detail: string;
}) {
  const tones = {
    warning: 'bg-warning-soft text-warning',
    danger: 'bg-danger-soft text-danger',
    info: 'bg-info-soft text-info',
    accent: 'bg-accent-soft text-accent-text',
  };
  return (
    <Link
      href={href}
      className="hover:bg-surface-2 group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors"
    >
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-lg',
          count ? tones[tone] : 'bg-surface-2 text-fg-3',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-fg block text-[13px] font-medium">{label}</span>
        <span className="text-fg-3 block truncate text-xs">{detail}</span>
      </span>
      <span className={cn('tabular text-lg font-semibold', count ? 'text-fg' : 'text-fg-3')}>
        {count}
      </span>
      <ArrowRight className="text-fg-3 size-4 opacity-0 transition-opacity group-hover:opacity-100" />
    </Link>
  );
}

export function Dashboard() {
  const user = useCurrentUser();
  const [range, setRange] = useState<Range>('30');
  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back${user ? `, ${user.name.split(' ')[0]}` : ''}`}
        description="How BrightX is doing, and what needs your attention today."
        actions={
          <SegmentedControl label="Date range" value={range} onChange={setRange} options={RANGES} />
        }
      />
      <DashboardBody days={Number(range)} />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <Skeleton className="h-80 rounded-xl xl:col-span-2" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}

const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const longDate = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const label = (key: string, long = false) =>
  (long ? longDate : shortDate).format(new Date(`${key}T00:00:00`));

function DashboardBody({ days }: { days: number }) {
  const current = useMemo(() => rangeQuery(days), [days]);
  const previous = useMemo(() => rangeQuery(days, days), [days]);
  const report = useApi<DashboardReport>('/reports/dashboard', current);
  const before = useApi<SalesReport>('/reports/sales', previous);
  const sales = useApi<SalesReport>('/reports/sales', current);
  const top = useApi<TopProduct[]>('/reports/top-products', { ...current, limit: 6 });
  const recent = useApi<Paged<unknown>>('/orders', { pageSize: 8 });
  const reviews = useApi<Paged<unknown>>('/reviews', { status: 'PENDING', pageSize: 1 });
  useEnsure(['integrations', 'products']);
  const integrations = useCollection('integrations');
  const products = useCollection('products');

  if (report.error) {
    return (
      <Card className="p-6">
        <p className="text-danger text-sm font-medium">The dashboard could not load.</p>
        <p className="text-fg-3 mt-1 text-sm">{report.error}</p>
      </Card>
    );
  }
  const data = report.data;
  if (!data) return <DashboardSkeleton />;

  const keys = dayKeys(days);
  const previousKeys = dayKeys(days, days);
  const revenueDaily = align(data.series, keys, (p) => p.revenue, true);
  const previousDaily = before.data ? align(before.data.series, previousKeys, (p) => p.revenue, true) : [];
  const ordersDaily = align(data.series, keys, (p) => p.orders);
  const aovDaily = keys.map((_, i) => (ordersDaily[i] ? revenueDaily[i]! / ordersDaily[i]! : 0));
  const labels = keys.map((k) => label(k));
  const channels = (sales.data?.byChannel ?? []).map((c) => ({
    label: CHANNELS[c.channel.toLowerCase() as keyof typeof CHANNELS] ?? c.channel,
    value: rupees(c.revenue),
  }));
  const methods = (sales.data?.byPaymentMethod ?? []).map((m) => ({
    label: PAYMENT_METHODS[m.method.toLowerCase() as keyof typeof PAYMENT_METHODS] ?? m.method,
    value: m.orders,
  }));
  const recentOrders = (recent.data?.data ?? []).map((o) => map.order(o));
  const failing = integrations.filter((i) => i.status === 'error').length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Net sales"
          value={formatMoneyCompact(rupees(data.revenue.value))}
          change={data.revenue.changePct}
          trend={revenueDaily}
          hint={`Last ${days} days, before refunds`}
        />
        <Kpi
          label="Orders"
          value={formatNumber(data.orders.value)}
          change={data.orders.changePct}
          trend={ordersDaily}
          hint="Placed, excluding cancelled and unpaid"
        />
        <Kpi
          label="Average order value"
          value={formatMoney(rupees(data.averageOrderValue.value))}
          change={data.averageOrderValue.changePct}
          trend={aovDaily}
          hint="Net sales per order"
        />
        <Kpi
          label="New customers"
          value={formatNumber(data.newCustomers)}
          change={null}
          hint={`${formatMoney(rupees(data.refunds.value))} refunded this period`}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <ChartCard
          className="xl:col-span-2"
          title="Revenue"
          description={`Daily net sales, last ${days} days compared with the ${days} days before`}
          legend={
            <Legend
              items={[
                { label: `Last ${days} days`, color: SERIES[0]! },
                { label: 'Previous period', color: 'var(--series-muted)', dashed: true },
              ]}
            />
          }
          table={{
            columns: ['Date', 'Net sales', 'Previous period'],
            rows: keys.map((key, i) => [
              label(key, true),
              formatMoney(revenueDaily[i]!),
              formatMoney(previousDaily[i] ?? 0),
            ]),
          }}
        >
          <LineChart
            labels={labels}
            series={[
              { id: 'current', label: `Last ${days} days`, values: revenueDaily },
              {
                id: 'previous',
                label: 'Previous period',
                values: previousDaily.length ? previousDaily : keys.map(() => 0),
                color: 'var(--series-muted)',
                dashed: true,
              },
            ]}
            format={formatMoneyCompact}
            tooltipLabel={(i) => `${label(keys[i]!, true)} vs ${label(previousKeys[i]!, true)}`}
            height={260}
          />
        </ChartCard>

        <Card>
          <CardHeader title="Needs attention" description="Work queues across the store" />
          <div className="space-y-0.5 px-2 pb-3">
            <Queue
              icon={<ClipboardList className="size-4" />}
              label="Orders to ship"
              count={data.queues.toShip}
              href="/orders?status=confirmed,processing,packed,partially-shipped"
              tone="info"
              detail="Confirmed, processing or packed"
            />
            <Queue
              icon={<CircleDollarSign className="size-4" />}
              label="Awaiting payment"
              count={data.queues.awaitingPayment}
              href="/orders?status=pending"
              tone="warning"
              detail="Online payments not yet captured"
            />
            <Queue
              icon={<RotateCcw className="size-4" />}
              label="Open returns"
              count={data.queues.openReturns}
              href="/returns?status=requested,approved,in-transit,received"
              tone="warning"
              detail="Requested, approved, in transit or received"
            />
            <Queue
              icon={<Star className="size-4" />}
              label="Reviews to moderate"
              count={reviews.data?.meta.totalItems ?? 0}
              href="/reviews?status=pending"
              tone="accent"
              detail="Waiting for approval"
            />
            <Queue
              icon={<PackageX className="size-4" />}
              label="Low or out of stock"
              count={data.queues.lowStockVariants}
              href="/inventory?state=low-stock,out-of-stock"
              tone="danger"
              detail="Variants at or below their reorder point"
            />
            <Queue
              icon={<PlugZap className="size-4" />}
              label="Failing integrations"
              count={failing}
              href="/integrations"
              tone="danger"
              detail="Connections reporting an error"
            />
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Sales channels"
          description={`Share of net sales, last ${days} days`}
          table={{
            columns: ['Channel', 'Net sales'],
            rows: channels.map((c) => [c.label, formatMoney(c.value)]),
          }}
        >
          {channels.length ? (
            <SegmentedBar segments={channels} format={formatMoneyCompact} />
          ) : (
            <p className="text-fg-3 text-sm">No sales in this period.</p>
          )}
        </ChartCard>
        <ChartCard
          title="Payment methods"
          description={`Orders by payment method, last ${days} days`}
          table={{
            columns: ['Method', 'Orders'],
            rows: methods.map((m) => [m.label, m.value]),
          }}
        >
          {methods.length ? (
            <SegmentedBar segments={methods} format={(v) => `${formatNumber(v)} orders`} />
          ) : (
            <p className="text-fg-3 text-sm">No sales in this period.</p>
          )}
        </ChartCard>
      </div>

      <div className="grid gap-5 xl:grid-cols-5">
        <Card className="overflow-hidden xl:col-span-3">
          <CardHeader
            title="Recent orders"
            action={
              <Link
                href="/orders"
                className="text-accent-text text-[13px] font-medium hover:underline"
              >
                View all
              </Link>
            }
          />
          <div className="border-border border-t">
            {recentOrders.length ? (
              <MiniTable
                rows={recentOrders}
                href={(o) => `/orders/${o.id}`}
                columns={[
                  {
                    header: 'Order',
                    cell: (o) => <span className="text-fg font-medium">{o.number}</span>,
                  },
                  { header: 'Customer', cell: (o) => o.customerName || 'Guest' },
                  {
                    header: 'Placed',
                    cell: (o) => (
                      <span className="text-fg-2 whitespace-nowrap">{timeAgo(o.createdAt)}</span>
                    ),
                  },
                  { header: 'Total', align: 'right', cell: (o) => formatMoney(o.total) },
                  { header: 'Payment', cell: (o) => <StatusBadge value={o.paymentStatus} /> },
                  { header: 'Status', cell: (o) => <StatusBadge value={o.status} /> },
                ]}
              />
            ) : (
              <p className="text-fg-3 px-5 py-8 text-center text-sm">
                {recent.loading ? 'Loading…' : 'No orders yet.'}
              </p>
            )}
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Top products" description={`By net sales, last ${days} days`} />
          <ul className="divide-border border-border divide-y border-t">
            {(top.data ?? []).map((row, index) => {
              const product = products.find((p) => p.id === row.productId);
              return (
                <li key={row.productId}>
                  <Link
                    href={`/products/${row.productId}`}
                    className="hover:bg-surface-2 flex items-center gap-3 px-5 py-2.5"
                  >
                    <span className="text-fg-3 tabular w-4 text-xs">{index + 1}</span>
                    <Thumb src={product?.image ?? ''} alt="" size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="text-fg block truncate text-[13px] font-medium">
                        {row.name}
                      </span>
                      <span className="text-fg-3 block text-xs">
                        {formatNumber(row.units)} sold
                        {row.returnRatePct ? ` · ${formatPercent(row.returnRatePct)} returned` : ''}
                      </span>
                    </span>
                    <span className="text-fg tabular text-[13px] font-medium">
                      {formatMoneyCompact(rupees(row.revenue))}
                    </span>
                  </Link>
                </li>
              );
            })}
            {top.data && top.data.length === 0 && (
              <li className="text-fg-3 px-5 py-8 text-center text-sm">No sales in this period.</li>
            )}
          </ul>
        </Card>
      </div>
      <p className="text-fg-3 flex items-center gap-1.5 text-xs">
        <Info className="size-3.5" />
        Net sales exclude cancelled and unpaid orders. Refunds are shown separately. Days are in
        India time.
      </p>
    </div>
  );
}
