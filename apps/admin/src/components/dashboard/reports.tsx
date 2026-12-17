'use client';

import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BarChart, BarList, ChartCard, LineChart } from '@/components/charts/charts';
import { MiniTable } from '@/components/data/mini-table';
import { PageHeader } from '@/components/resource/page-header';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/controls';
import { Card, CardHeader, Skeleton } from '@/components/ui/display';
import { Tabs } from '@/components/ui/overlay';
import { errorMessage, rupees, type Query } from '@/lib/api/client';
import {
  align,
  dayKeys,
  downloadReport,
  rangeQuery,
  useApi,
  type CustomersReport,
  type GstReport,
  type InventoryValuation,
  type SalesReport,
  type TopProduct,
} from '@/lib/api/reports';
import { CHANNELS, PAYMENT_METHODS } from '@/lib/resources/sales';
import { useAdmin } from '@/lib/store';
import { formatMoney, formatMoneyCompact, formatNumber, formatPercent } from '@/lib/utils';

type Range = '30' | '90' | '180';
type Tab = 'sales' | 'products' | 'customers' | 'inventory' | 'tax';

const TABS: { id: Tab; label: string }[] = [
  { id: 'sales', label: 'Sales' },
  { id: 'products', label: 'Products' },
  { id: 'customers', label: 'Customers' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'tax', label: 'GST & tax' },
];

const money = (paise: number) => formatMoney(rupees(paise));
const compact = (paise: number) => formatMoneyCompact(rupees(paise));
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dayLabel = (key: string) => shortDate.format(new Date(`${key}T00:00:00`));

export function Reports() {
  const [range, setRange] = useState<Range>('90');
  const [tab, setTab] = useState<Tab>('sales');
  const days = Number(range);
  const query = useMemo(() => rangeQuery(days), [days]);
  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & analytics"
        description="Sales, product, customer, inventory and GST reporting from live store data. Days are in India time."
        actions={
          <>
            <SegmentedControl
              label="Date range"
              value={range}
              onChange={setRange}
              options={[
                { value: '30', label: '30 days' },
                { value: '90', label: '90 days' },
                { value: '180', label: '180 days' },
              ]}
            />
            <Exporter path="/reports/orders-export" query={query} name="orders" label="Order register" />
          </>
        }
      />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'sales' && <SalesTab days={days} query={query} />}
      {tab === 'products' && <ProductsTab days={days} query={query} />}
      {tab === 'customers' && <CustomersTab days={days} query={query} />}
      {tab === 'inventory' && <InventoryTab />}
      {tab === 'tax' && <TaxTab days={days} query={query} />}
    </div>
  );
}

function Exporter({
  path,
  query,
  name,
  label = 'Export CSV',
}: {
  path: string;
  query: Query;
  name: string;
  label?: string;
}) {
  const toast = useAdmin((state) => state.toast);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      icon={<Download />}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadReport(path, query, name);
        } catch (error) {
          toast({ title: 'Export failed', description: errorMessage(error), tone: 'error' });
        } finally {
          setBusy(false);
        }
      }}
    >
      {label}
    </Button>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-fg-2 text-xs font-medium">{label}</p>
      <p className="text-fg mt-1 text-xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="text-fg-3 mt-0.5 text-xs">{hint}</p>}
    </div>
  );
}

function Loading({ error }: { error?: string }) {
  if (error)
    return (
      <Card className="p-6">
        <p className="text-danger text-sm font-medium">This report could not load.</p>
        <p className="text-fg-3 mt-1 text-sm">{error}</p>
      </Card>
    );
  return <Skeleton className="h-96 rounded-xl" />;
}

const label = (map: Record<string, string>, value: string) => map[value.toLowerCase()] ?? value;

function SalesTab({ days, query }: { days: number; query: Query }) {
  const daily = useApi<SalesReport>('/reports/sales', query);
  const weekly = useApi<SalesReport>('/reports/sales', { ...query, interval: 'week' });
  const data = daily.data;
  if (!data) return <Loading error={daily.error} />;
  const keys = dayKeys(days);
  const revenue = align(data.series, keys, (p) => p.revenue, true);
  const totals = data.series.reduce(
    (t, p) => ({
      revenue: t.revenue + p.revenue,
      orders: t.orders + p.orders,
      discounts: t.discounts + p.discounts,
      tax: t.tax + p.tax,
    }),
    { revenue: 0, orders: 0, discounts: 0, tax: 0 },
  );
  const weeks = (weekly.data?.series ?? []).map((p) => ({
    label: dayLabel(p.period),
    value: p.orders,
    hint: `Week of ${dayLabel(p.period)}`,
    revenue: p.revenue,
    discounts: p.discounts,
    tax: p.tax,
  }));
  return (
    <div className="space-y-5">
      <Card className="divide-border grid grid-cols-2 divide-x lg:grid-cols-4">
        <Stat label="Net sales" value={compact(totals.revenue)} hint={`${formatNumber(totals.orders)} orders`} />
        <Stat
          label="Average order value"
          value={money(totals.orders ? Math.round(totals.revenue / totals.orders) : 0)}
        />
        <Stat label="Discounts" value={compact(totals.discounts)} />
        <Stat label="GST collected" value={compact(totals.tax)} hint="Included in net sales" />
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <ChartCard
          title="Net sales per day"
          description={`Last ${days} days`}
          table={{
            columns: ['Date', 'Net sales'],
            rows: keys.map((k, i) => [dayLabel(k), formatMoney(revenue[i]!)]),
          }}
        >
          <LineChart
            labels={keys.map(dayLabel)}
            series={[{ id: 'net', label: 'Net sales', values: revenue }]}
            format={formatMoneyCompact}
            height={240}
          />
        </ChartCard>
        <ChartCard
          title="Orders per week"
          description="Excluding cancelled and unpaid orders"
          table={{ columns: ['Week', 'Orders'], rows: weeks.map((w) => [w.hint, w.value]) }}
        >
          <BarChart data={weeks} format={(v) => formatNumber(Math.round(v))} height={240} />
        </ChartCard>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="By payment method"
          description="Net sales"
          table={{
            columns: ['Method', 'Orders', 'Net sales'],
            rows: data.byPaymentMethod.map((m) => [label(PAYMENT_METHODS, m.method), m.orders, money(m.revenue)]),
          }}
        >
          <BarList
            items={data.byPaymentMethod.map((m) => ({
              id: m.method,
              label: label(PAYMENT_METHODS, m.method),
              value: rupees(m.revenue),
              hint: `${formatNumber(m.orders)} orders`,
            }))}
            format={formatMoneyCompact}
          />
        </ChartCard>
        <ChartCard
          title="By channel"
          description="Net sales"
          table={{
            columns: ['Channel', 'Orders', 'Net sales'],
            rows: data.byChannel.map((c) => [label(CHANNELS, c.channel), c.orders, money(c.revenue)]),
          }}
        >
          <BarList
            items={data.byChannel.map((c) => ({
              id: c.channel,
              label: label(CHANNELS, c.channel),
              value: rupees(c.revenue),
              hint: `${formatNumber(c.orders)} orders`,
            }))}
            format={formatMoneyCompact}
          />
        </ChartCard>
      </div>
      <Card className="overflow-hidden">
        <CardHeader
          title="Weekly summary"
          action={<Exporter path="/reports/sales" query={{ ...query, interval: 'week' }} name="sales-weekly" />}
        />
        <div className="border-border border-t">
          <MiniTable
            rows={weeks}
            empty="No sales in this period."
            columns={[
              { header: 'Week', cell: (r) => r.hint },
              { header: 'Orders', align: 'right', cell: (r) => formatNumber(r.value) },
              { header: 'Net sales', align: 'right', cell: (r) => money(r.revenue) },
              { header: 'Discounts', align: 'right', cell: (r) => money(r.discounts) },
              { header: 'GST', align: 'right', cell: (r) => money(r.tax) },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}

function ProductsTab({ days, query }: { days: number; query: Query }) {
  const top = useApi<TopProduct[]>('/reports/top-products', { ...query, limit: 50 });
  if (!top.data) return <Loading error={top.error} />;
  const rows = top.data;
  return (
    <div className="space-y-5">
      <ChartCard
        title="Best sellers"
        description={`Net sales, last ${days} days`}
        table={{
          columns: ['Product', 'Units', 'Net sales'],
          rows: rows.map((r) => [r.name, r.units, money(r.revenue)]),
        }}
      >
        {rows.length ? (
          <BarList
            items={rows.map((r) => ({
              id: r.productId,
              label: r.name,
              value: rupees(r.revenue),
              href: `/products/${r.productId}`,
              hint: `${formatNumber(r.units)} units`,
            }))}
            format={formatMoneyCompact}
            max={10}
          />
        ) : (
          <p className="text-fg-3 text-sm">No sales in this period.</p>
        )}
      </ChartCard>
      <Card className="overflow-hidden">
        <CardHeader
          title="Product performance"
          action={<Exporter path="/reports/top-products" query={{ ...query, limit: 100 }} name="top-products" />}
        />
        <div className="border-border border-t">
          <MiniTable
            rows={rows}
            href={(r) => `/products/${r.productId}`}
            empty="No sales in this period."
            columns={[
              { header: 'Product', cell: (r) => <span className="text-fg font-medium">{r.name}</span> },
              { header: 'Brand', cell: (r) => r.brand },
              { header: 'Units', align: 'right', cell: (r) => formatNumber(r.units) },
              { header: 'Net sales', align: 'right', cell: (r) => money(r.revenue) },
              { header: 'Returned', align: 'right', cell: (r) => formatNumber(r.returned) },
              { header: 'Return rate', align: 'right', cell: (r) => formatPercent(r.returnRatePct) },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}

function CustomersTab({ days, query }: { days: number; query: Query }) {
  const report = useApi<CustomersReport>('/reports/customers', { ...query, limit: 25 });
  const data = report.data;
  if (!data) return <Loading error={report.error} />;
  return (
    <div className="space-y-5">
      <Card className="divide-border grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Stat label="Buyers" value={formatNumber(data.buyers)} hint={`Customers who ordered in the last ${days} days`} />
        <Stat label="Repeat buyers" value={formatNumber(data.repeatBuyers)} hint="Two or more orders" />
        <Stat label="Repeat rate" value={formatPercent(data.repeatRatePct)} />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Top customers" description={`By net sales, last ${days} days`} />
        <div className="border-border border-t">
          <MiniTable
            rows={data.topCustomers}
            href={(r) => `/customers/${r.id}`}
            empty="No orders in this period."
            columns={[
              { header: 'Customer', cell: (r) => <span className="text-fg font-medium">{r.name}</span> },
              { header: 'Email', cell: (r) => r.email },
              { header: 'Orders', align: 'right', cell: (r) => formatNumber(r.orders) },
              { header: 'Net sales', align: 'right', cell: (r) => money(r.revenue) },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}

function InventoryTab() {
  const report = useApi<InventoryValuation>('/reports/inventory-valuation');
  const data = report.data;
  if (!data) return <Loading error={report.error} />;
  return (
    <div className="space-y-5">
      <Card className="divide-border grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Stat label="Units on hand" value={formatNumber(data.total.units)} />
        <Stat label="Value at cost" value={compact(data.total.costValue)} hint="Variants without a cost count as zero" />
        <Stat label="Value at selling price" value={compact(data.total.retailValue)} />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Stock by warehouse" description="Current position, not limited to the date range" />
        <div className="border-border border-t">
          <MiniTable
            rows={data.warehouses}
            empty="No stock recorded yet."
            columns={[
              { header: 'Warehouse', cell: (r) => <span className="text-fg font-medium">{r.warehouse}</span> },
              { header: 'SKUs in stock', align: 'right', cell: (r) => formatNumber(r.skus) },
              { header: 'Units', align: 'right', cell: (r) => formatNumber(r.units) },
              { header: 'Reserved', align: 'right', cell: (r) => formatNumber(r.reserved) },
              { header: 'At cost', align: 'right', cell: (r) => money(r.costValue) },
              { header: 'At price', align: 'right', cell: (r) => money(r.retailValue) },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}

function TaxTab({ days, query }: { days: number; query: Query }) {
  const report = useApi<GstReport>('/reports/gst', query);
  const data = report.data;
  if (!data) return <Loading error={report.error} />;
  const docs = (type: string) => data.documents.find((d) => d.type === type)?._count ?? 0;
  const tax = data.total.cgst + data.total.sgst + data.total.igst;
  return (
    <div className="space-y-5">
      <Card className="divide-border grid grid-cols-2 divide-x lg:grid-cols-4">
        <Stat label="Taxable value" value={compact(data.total.taxable)} hint={`Last ${days} days`} />
        <Stat label="GST" value={compact(tax)} hint={`CGST ${compact(data.total.cgst)} · SGST ${compact(data.total.sgst)}`} />
        <Stat label="IGST" value={compact(data.total.igst)} hint="Inter-state supplies" />
        <Stat
          label="Documents"
          value={formatNumber(docs('TAX_INVOICE') + docs('CREDIT_NOTE'))}
          hint={`${formatNumber(docs('TAX_INVOICE'))} invoices · ${formatNumber(docs('CREDIT_NOTE'))} credit notes`}
        />
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="By GST rate" description="Invoices less credit notes" />
          <div className="border-border border-t">
            <MiniTable
              rows={data.byRate}
              empty="No invoices in this period."
              columns={[
                { header: 'Rate', cell: (r) => formatPercent(r.rateBps / 100) },
                { header: 'Taxable', align: 'right', cell: (r) => money(r.taxable) },
                { header: 'CGST', align: 'right', cell: (r) => money(r.cgst) },
                { header: 'SGST', align: 'right', cell: (r) => money(r.sgst) },
                { header: 'IGST', align: 'right', cell: (r) => money(r.igst) },
              ]}
            />
          </div>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader
            title="HSN summary"
            action={<Exporter path="/reports/gst" query={query} name="gst-hsn" />}
          />
          <div className="border-border border-t">
            <MiniTable
              rows={data.byHsn}
              empty="No invoices in this period."
              columns={[
                { header: 'HSN', cell: (r) => r.hsnCode },
                { header: 'Taxable', align: 'right', cell: (r) => money(r.taxable) },
                { header: 'Tax', align: 'right', cell: (r) => money(r.tax) },
              ]}
            />
          </div>
        </Card>
      </div>
      <p className="text-fg-3 text-xs">
        A working summary for filing. Check figures against your GST returns before you file.
      </p>
    </div>
  );
}
