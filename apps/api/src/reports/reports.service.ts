import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@brightxstain/database';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReportRangeDto } from './reports.dto.js';

/** Orders that count as sales (placed and not cancelled, paid or COD). */
const SALE_FILTER = Prisma.sql`o.status NOT IN ('CANCELLED', 'PENDING')`;

export function resolveRange(query: ReportRangeDto, now: Date = new Date()) {
  const to = query.to ? new Date(query.to) : new Date(now);
  if (to.getUTCHours() === 0 && to.getUTCMinutes() === 0 && to.getUTCSeconds() === 0) to.setUTCHours(23, 59, 59, 999);
  const from = query.from ? new Date(query.from) : new Date(to.getTime() - 30 * 86_400_000);
  if (from > to) throw new BadRequestException('from must be before to');
  if (to.getTime() - from.getTime() > 366 * 2 * 86_400_000) throw new BadRequestException('Ranges are limited to two years');
  return { from, to };
}

/**
 * Reporting queries. Aggregations run in SQL; amounts are paise. Dates are
 * bucketed in India time (Asia/Kolkata) so a day means an Indian business day.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(query: ReportRangeDto) {
    const { from, to } = resolveRange(query);
    const span = to.getTime() - from.getTime();
    const prevFrom = new Date(from.getTime() - span);
    const [current, previous, pendingOrders, toShip, openReturns, lowStock, customers] = await Promise.all([
      this.kpis(from, to),
      this.kpis(prevFrom, from),
      this.prisma.order.count({ where: { status: 'PENDING' } }),
      this.prisma.order.count({ where: { status: { in: ['CONFIRMED', 'PROCESSING', 'PACKED', 'PARTIALLY_SHIPPED'] } } }),
      this.prisma.returnRequest.count({ where: { status: { in: ['REQUESTED', 'APPROVED', 'IN_TRANSIT', 'RECEIVED'] } } }),
      this.prisma.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*)::int AS count FROM (
          SELECT i.variant_id FROM inventory_items i
          JOIN product_variants v ON v.id = i.variant_id AND v.status = 'ACTIVE'
          GROUP BY i.variant_id HAVING SUM(i.on_hand - i.reserved) <= MAX(i.reorder_point)) t`,
      this.prisma.customer.count({ where: { createdAt: { gte: from, lte: to } } }),
    ]);
    const change = (a: number, b: number) => (b === 0 ? null : Math.round(((a - b) / b) * 1000) / 10);
    return {
      range: { from, to },
      revenue: { value: current.revenue, changePct: change(current.revenue, previous.revenue) },
      orders: { value: current.orders, changePct: change(current.orders, previous.orders) },
      averageOrderValue: { value: current.aov, changePct: change(current.aov, previous.aov) },
      refunds: { value: current.refunds },
      newCustomers: customers,
      queues: { awaitingPayment: pendingOrders, toShip, openReturns, lowStockVariants: lowStock[0]?.count ?? 0 },
      series: await this.salesSeries(from, to, query.interval ?? 'day'),
    };
  }

  private async kpis(from: Date, to: Date) {
    const [row] = await this.prisma.$queryRaw<{ revenue: number; orders: number }[]>`
      SELECT COALESCE(SUM(o.grand_total), 0)::bigint::int AS revenue, COUNT(*)::int AS orders
      FROM orders o WHERE ${SALE_FILTER} AND o.placed_at BETWEEN ${from} AND ${to}`;
    const [refund] = await this.prisma.$queryRaw<{ refunds: number }[]>`
      SELECT COALESCE(SUM(amount), 0)::bigint::int AS refunds FROM refunds
      WHERE status = 'PROCESSED' AND processed_at BETWEEN ${from} AND ${to}`;
    const revenue = Number(row?.revenue ?? 0);
    const orders = Number(row?.orders ?? 0);
    return { revenue, orders, aov: orders ? Math.round(revenue / orders) : 0, refunds: Number(refund?.refunds ?? 0) };
  }

  async salesSeries(from: Date, to: Date, interval: 'day' | 'week' | 'month') {
    const rows = await this.prisma.$queryRaw<{ bucket: Date; revenue: number; orders: number; discounts: number; tax: number }[]>`
      SELECT date_trunc(${interval}, o.placed_at AT TIME ZONE 'Asia/Kolkata') AS bucket,
             SUM(o.grand_total)::bigint::int AS revenue, COUNT(*)::int AS orders,
             SUM(o.discount_total)::bigint::int AS discounts, SUM(o.tax_total)::bigint::int AS tax
      FROM orders o
      WHERE ${SALE_FILTER} AND o.placed_at BETWEEN ${from} AND ${to}
      GROUP BY 1 ORDER BY 1`;
    return rows.map((r) => ({ period: r.bucket.toISOString().slice(0, 10), revenue: Number(r.revenue), orders: Number(r.orders), discounts: Number(r.discounts), tax: Number(r.tax) }));
  }

  async sales(query: ReportRangeDto) {
    const { from, to } = resolveRange(query);
    const [series, byMethod, byChannel] = await Promise.all([
      this.salesSeries(from, to, query.interval ?? 'day'),
      this.prisma.$queryRaw<{ method: string; orders: number; revenue: number }[]>`
        SELECT o.payment_method::text AS method, COUNT(*)::int AS orders, SUM(o.grand_total)::bigint::int AS revenue
        FROM orders o WHERE ${SALE_FILTER} AND o.placed_at BETWEEN ${from} AND ${to} GROUP BY 1 ORDER BY 3 DESC`,
      this.prisma.$queryRaw<{ channel: string; orders: number; revenue: number }[]>`
        SELECT o.channel::text AS channel, COUNT(*)::int AS orders, SUM(o.grand_total)::bigint::int AS revenue
        FROM orders o WHERE ${SALE_FILTER} AND o.placed_at BETWEEN ${from} AND ${to} GROUP BY 1 ORDER BY 3 DESC`,
    ]);
    return { range: { from, to }, series, byPaymentMethod: byMethod, byChannel };
  }

  /**
   * GST summary from issued tax invoices minus credit notes, by rate and
   * supply type (intra-state CGST+SGST vs inter-state IGST): the GSTR-1 view.
   */
  async gst(query: ReportRangeDto) {
    const { from, to } = resolveRange(query);
    const rows = await this.prisma.$queryRaw<
      { type: string; rate_bps: number; hsn: string | null; taxable: number; cgst: number; sgst: number; igst: number; documents: number }[]
    >`
      SELECT i.type::text AS type, (l->>'rateBps')::int AS rate_bps, l->>'hsnCode' AS hsn,
             SUM((l->>'taxable')::bigint)::bigint::int AS taxable, SUM((l->>'cgst')::bigint)::bigint::int AS cgst,
             SUM((l->>'sgst')::bigint)::bigint::int AS sgst, SUM((l->>'igst')::bigint)::bigint::int AS igst,
             COUNT(DISTINCT i.id)::int AS documents
      FROM invoices i, jsonb_array_elements(i.lines) l
      WHERE i.issued_at BETWEEN ${from} AND ${to}
      GROUP BY 1, 2, 3 ORDER BY 2, 3`;
    const sign = (type: string) => (type === 'CREDIT_NOTE' ? -1 : 1);
    const byRate = new Map<number, { rateBps: number; taxable: number; cgst: number; sgst: number; igst: number }>();
    const byHsn = new Map<string, { hsnCode: string; taxable: number; tax: number }>();
    for (const r of rows) {
      const s = sign(r.type);
      const rate = byRate.get(r.rate_bps) ?? { rateBps: r.rate_bps, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
      rate.taxable += s * Number(r.taxable);
      rate.cgst += s * Number(r.cgst);
      rate.sgst += s * Number(r.sgst);
      rate.igst += s * Number(r.igst);
      byRate.set(r.rate_bps, rate);
      const key = r.hsn ?? 'NA';
      const hsn = byHsn.get(key) ?? { hsnCode: key, taxable: 0, tax: 0 };
      hsn.taxable += s * Number(r.taxable);
      hsn.tax += s * (Number(r.cgst) + Number(r.sgst) + Number(r.igst));
      byHsn.set(key, hsn);
    }
    const rates = [...byRate.values()];
    const total = rates.reduce(
      (t, r) => ({ taxable: t.taxable + r.taxable, cgst: t.cgst + r.cgst, sgst: t.sgst + r.sgst, igst: t.igst + r.igst }),
      { taxable: 0, cgst: 0, sgst: 0, igst: 0 },
    );
    const documents = await this.prisma.invoice.groupBy({ by: ['type'], where: { issuedAt: { gte: from, lte: to } }, _count: true });
    return { range: { from, to }, byRate: rates, byHsn: [...byHsn.values()], total, documents };
  }

  /** Stock value at cost and at selling price, per warehouse. */
  async inventoryValuation() {
    const rows = await this.prisma.$queryRaw<{ warehouse: string; units: number; reserved: number; cost_value: number; retail_value: number; skus: number }[]>`
      SELECT w.code AS warehouse, SUM(i.on_hand)::int AS units, SUM(i.reserved)::int AS reserved,
             SUM(i.on_hand::bigint * COALESCE(v.cost, 0))::bigint AS cost_value,
             SUM(i.on_hand::bigint * v.price)::bigint AS retail_value,
             COUNT(*) FILTER (WHERE i.on_hand > 0)::int AS skus
      FROM inventory_items i
      JOIN warehouses w ON w.id = i.warehouse_id
      JOIN product_variants v ON v.id = i.variant_id
      GROUP BY w.code ORDER BY w.code`;
    const data = rows.map((r) => ({ warehouse: r.warehouse, units: r.units, reserved: r.reserved, skus: r.skus, costValue: Number(r.cost_value), retailValue: Number(r.retail_value) }));
    return {
      warehouses: data,
      total: data.reduce((t, r) => ({ units: t.units + r.units, costValue: t.costValue + r.costValue, retailValue: t.retailValue + r.retailValue }), { units: 0, costValue: 0, retailValue: 0 }),
    };
  }

  async topProducts(query: ReportRangeDto) {
    const { from, to } = resolveRange(query);
    const rows = await this.prisma.$queryRaw<{ product_id: string; name: string; brand: string; units: number; revenue: number; returned: number }[]>`
      SELECT oi.product_id, MAX(oi.product_name) AS name, MAX(oi.brand_name) AS brand,
             SUM(oi.quantity)::int AS units, SUM(oi.total)::bigint::int AS revenue, SUM(oi.returned_quantity)::int AS returned
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE ${SALE_FILTER} AND o.placed_at BETWEEN ${from} AND ${to}
      GROUP BY oi.product_id ORDER BY revenue DESC LIMIT ${query.limit ?? 20}`;
    return rows.map((r) => ({ productId: r.product_id, name: r.name, brand: r.brand, units: r.units, revenue: Number(r.revenue), returned: r.returned, returnRatePct: r.units ? Math.round((r.returned / r.units) * 1000) / 10 : 0 }));
  }

  async customers(query: ReportRangeDto) {
    const { from, to } = resolveRange(query);
    const [top, [cohort]] = await Promise.all([
      this.prisma.$queryRaw<{ id: string; name: string; email: string; orders: number; revenue: number }[]>`
        SELECT c.id, c.name, c.email, COUNT(o.id)::int AS orders, SUM(o.grand_total)::bigint::int AS revenue
        FROM orders o JOIN customers c ON c.id = o.customer_id
        WHERE ${SALE_FILTER} AND o.placed_at BETWEEN ${from} AND ${to}
        GROUP BY c.id ORDER BY revenue DESC LIMIT ${query.limit ?? 20}`,
      this.prisma.$queryRaw<{ buyers: number; repeat: number }[]>`
        SELECT COUNT(*)::int AS buyers, COUNT(*) FILTER (WHERE n > 1)::int AS repeat FROM (
          SELECT o.customer_id, COUNT(*) AS n FROM orders o
          WHERE ${SALE_FILTER} AND o.placed_at BETWEEN ${from} AND ${to} GROUP BY 1) t`,
    ]);
    return {
      range: { from, to },
      buyers: cohort?.buyers ?? 0,
      repeatBuyers: cohort?.repeat ?? 0,
      repeatRatePct: cohort?.buyers ? Math.round((cohort.repeat / cohort.buyers) * 1000) / 10 : 0,
      topCustomers: top.map((r) => ({ ...r, revenue: Number(r.revenue) })),
    };
  }

  /** Flat order export for accounting. */
  async ordersExport(query: ReportRangeDto) {
    const { from, to } = resolveRange(query);
    const orders = await this.prisma.order.findMany({
      where: { placedAt: { gte: from, lte: to } },
      orderBy: { placedAt: 'asc' },
      take: 50_000,
      select: {
        number: true, placedAt: true, status: true, paymentStatus: true, paymentMethod: true, email: true,
        subtotal: true, discountTotal: true, shippingTotal: true, codFee: true, giftWrapFee: true, taxTotal: true,
        grandTotal: true, refundedTotal: true, couponCode: true, placeOfSupply: true,
      },
    });
    const rupees = (p: number) => (p / 100).toFixed(2);
    return orders.map((o) => ({
      number: o.number, placedAt: o.placedAt, status: o.status, paymentStatus: o.paymentStatus, paymentMethod: o.paymentMethod,
      email: o.email, placeOfSupply: o.placeOfSupply, coupon: o.couponCode ?? '',
      subtotal: rupees(o.subtotal), discount: rupees(o.discountTotal), shipping: rupees(o.shippingTotal), codFee: rupees(o.codFee),
      giftWrap: rupees(o.giftWrapFee), gst: rupees(o.taxTotal), total: rupees(o.grandTotal), refunded: rupees(o.refundedTotal),
    }));
  }
}
