import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Invoice } from '@brightxstain/database';
import { PricingService } from '../catalog/pricing/pricing.service.js';
import { DomainEvents } from '../common/events/domain-events.js';
import { JobsService } from '../commerce/jobs.service.js';
import { PaymentsService } from '../commerce/payments/payments.service.js';
import { PaymentGateway } from '../commerce/payments/providers/provider.factory.js';
import { canMoveShipment, ShipmentsService } from '../commerce/shipments/shipments.service.js';
import { SettingsService } from '../configuration/settings.service.js';
import { StockService } from '../inventory/stock.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PurchaseEvent } from './adapters/analytics.adapters.js';
import type { TallyVoucher } from './adapters/tally.adapter.js';
import { str } from './adapter.js';
import { IntegrationsService } from './integrations.service.js';
import { feedIssues, type FeedVariant, merchantFeedXml } from './merchant-feed.js';

/**
 * Connects integrations to the business: scheduled syncs (payment
 * reconciliation, tracking, ERP stock), event-driven pushes (analytics,
 * Tally, ERP orders) and the payment gateway switch.
 */
@Injectable()
export class IntegrationHooksService implements OnModuleInit {
  private readonly logger = new Logger(IntegrationHooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly integrations: IntegrationsService,
    private readonly gateway: PaymentGateway,
    private readonly payments: PaymentsService,
    private readonly shipments: ShipmentsService,
    private readonly stock: StockService,
    private readonly pricing: PricingService,
    private readonly settings: SettingsService,
    private readonly events: DomainEvents,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register({ name: 'integration-retries', everyMs: 60_000, run: () => this.integrations.retryDue() });
    this.jobs.register({ name: 'integration-schedules', everyMs: 5 * 60_000, run: () => this.integrations.runScheduled() });

    this.integrations.onChange(async (row) => {
      if (row.key !== 'razorpay') return;
      const resolved = await this.integrations.resolve('razorpay');
      const usable = row.enabled && row.status !== 'ERROR' && row.status !== 'NOT_CONFIGURED';
      this.gateway.useRazorpay(
        usable && resolved
          ? { keyId: str(resolved.config['keyId']), keySecret: resolved.credentials['keySecret'] ?? '', webhookSecret: resolved.credentials['webhookSecret'] ?? '' }
          : null,
      );
    });

    this.integrations.registerHandler('razorpay', 'payments.reconcile', {
      prepare: async () => {
        const pending = await this.prisma.payment.findMany({
          where: { provider: 'razorpay', status: 'PENDING', createdAt: { lte: new Date(Date.now() - 10 * 60_000), gte: new Date(Date.now() - 3 * 86_400_000) }, providerOrderId: { not: null } },
          select: { providerOrderId: true },
          take: 50,
        });
        return pending.length ? { providerOrderIds: pending.map((p) => p.providerOrderId!) } : null;
      },
      apply: async (output) => {
        const results = (output['results'] as { providerOrderId: string; status: string; paymentId?: string; amount?: number }[]) ?? [];
        let changed = 0;
        for (const r of results) {
          if (r.status === 'captured' && r.paymentId) {
            await this.payments.capture({ providerOrderId: r.providerOrderId, providerPaymentId: r.paymentId, amount: r.amount });
            changed += 1;
          } else if (r.status === 'failed') {
            await this.payments.fail(r.providerOrderId, 'Payment failed at Razorpay (reconciliation)', r.paymentId);
            changed += 1;
          }
        }
        return { message: `Checked ${results.length} pending payment(s), updated ${changed}` };
      },
    });

    this.integrations.registerHandler('shiprocket', 'tracking.sync', {
      prepare: async () => {
        const open = await this.prisma.shipment.findMany({
          where: { carrier: { code: 'SHIPROCKET' }, status: { notIn: ['DELIVERED', 'RTO', 'CANCELLED'] } },
          select: { awb: true },
          take: 100,
        });
        return open.length ? { awbs: open.map((s) => s.awb) } : null;
      },
      apply: async (output) => {
        const updates = (output['updates'] as { awb: string; events: { mapped: string | null; location: string; description: string; at: string }[] }[]) ?? [];
        let moved = 0;
        for (const update of updates) moved += (await this.applyTracking(update.awb, update.events)) ? 1 : 0;
        return { message: `Tracked ${updates.length} shipment(s), ${moved} moved on` };
      },
    });

    this.integrations.registerHandler('marg', 'stock.pull', {
      apply: async (output) => this.applyErpStock(output['rows'] as { sku: string; quantity: number }[], str(output['warehouseCode'])),
    });

    this.integrations.registerHandler('merchant-center', 'feed.validate', {
      prepare: async () => {
        const items = await this.feedItems();
        return { total: items.length, issues: items.map((i) => ({ id: i.sku, problems: feedIssues(i) })).filter((i) => i.problems.length) };
      },
    });

    this.integrations.registerHandler('search-console', 'sitemap.submit', {
      prepare: async () => ({ sitemapUrl: `${(await this.settings.get('seo')).siteUrl.replace(/\/+$/, '')}/sitemap.xml` }),
    });

    this.events.on('order.confirmed', async ({ orderId }) => {
      const event = await this.purchaseEvent(orderId, false);
      if (!event) return;
      await Promise.all([
        this.integrations.runQuietly('ga4', 'event.send', { event }),
        this.integrations.runQuietly('meta-pixel', 'event.send', { event }),
        this.pushOrderToErp(orderId),
      ]);
    });
    this.events.on('refund.processed', async ({ refundId, orderId }) => {
      const refund = await this.prisma.refund.findUnique({ where: { id: refundId }, include: { creditNote: true } });
      const event = await this.purchaseEvent(orderId, true, refund?.amount);
      if (event) await this.integrations.runQuietly('ga4', 'event.send', { event });
      if (refund?.creditNote) await this.pushVoucher(refund.creditNote);
    });
    this.events.on('invoice.issued', async ({ invoiceId }) => {
      const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
      if (invoice) await this.pushVoucher(invoice);
    });
  }

  /** Applies the newest courier scan that moves the shipment forward. */
  async applyTracking(awb: string, events: { mapped: string | null; location: string; description: string; at: string }[]): Promise<boolean> {
    const shipment = await this.prisma.shipment.findUnique({ where: { awb } });
    if (!shipment) return false;
    const latest = events
      .filter((e) => e.mapped && e.mapped !== shipment.status && canMoveShipment(shipment.status, e.mapped as never))
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())[0];
    if (!latest) return false;
    await this.shipments.addEvent(
      shipment.id,
      { status: latest.mapped as never, location: latest.location?.slice(0, 120), description: latest.description?.slice(0, 300), occurredAt: Number.isNaN(Date.parse(latest.at)) ? undefined : new Date(latest.at) },
      { name: 'Shiprocket' },
    );
    return true;
  }

  private async applyErpStock(rows: { sku: string; quantity: number }[], warehouseCode: string) {
    const warehouse = await this.prisma.warehouse.findUnique({ where: { code: warehouseCode } });
    if (!warehouse) return { itemsFailed: rows.length, itemsSucceeded: 0, message: `Warehouse ${warehouseCode} does not exist` };
    let updated = 0;
    let unchanged = 0;
    let failed = 0;
    for (const row of rows) {
      const variant = await this.prisma.productVariant.findUnique({ where: { sku: row.sku }, select: { id: true } });
      if (!variant) {
        failed += 1;
        await this.integrations.log('marg', null, 'WARN', `SKU ${row.sku} from the ERP is not in the catalogue`);
        continue;
      }
      const target = Math.max(0, Math.floor(row.quantity));
      try {
        const changed = await this.prisma.$transaction(async (tx) => {
          const item = await tx.inventoryItem.findUnique({ where: { variantId_warehouseId: { variantId: variant.id, warehouseId: warehouse.id } } });
          const delta = target - (item?.onHand ?? 0);
          if (delta === 0) return false;
          await this.stock.adjust(tx, { variantId: variant.id, warehouseId: warehouse.id, delta, type: 'ADJUSTMENT', reference: 'MARG', note: 'Stock sync from Marg ERP', actor: { name: 'Marg ERP' } });
          return true;
        });
        if (changed) updated += 1;
        else unchanged += 1;
      } catch (error) {
        failed += 1;
        await this.integrations.log('marg', null, 'WARN', `SKU ${row.sku}: ${(error as Error).message}`);
      }
    }
    return { itemsTotal: rows.length, itemsSucceeded: updated + unchanged, itemsFailed: failed, message: `${updated} updated, ${unchanged} unchanged, ${failed} skipped` };
  }

  private async pushOrderToErp(orderId: string) {
    const marg = await this.integrations.resolve('marg');
    if (!marg?.row.enabled || !str(marg.config['ordersPath'])) return;
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) return;
    await this.integrations.runQuietly('marg', 'orders.push', {
      order: {
        number: order.number,
        date: order.placedAt,
        customer: { email: order.email, phone: order.phone, address: order.shippingAddress },
        paymentMethod: order.paymentMethod,
        items: order.items.map((i) => ({ sku: i.sku, name: i.productName, quantity: i.quantity, rate: i.unitPrice / 100, discount: i.discount / 100, gstRate: i.gstRateBps / 100, hsn: i.hsnCode })),
        shipping: order.shippingTotal / 100,
        total: order.grandTotal / 100,
      },
    });
  }

  private async pushVoucher(invoice: Invoice) {
    const tally = await this.integrations.resolve('tally');
    if (!tally?.row.enabled || tally.config['autoPush'] !== true) return;
    const order = await this.prisma.order.findUnique({ where: { id: invoice.orderId }, select: { number: true } });
    const voucher: TallyVoucher = {
      type: invoice.type === 'CREDIT_NOTE' ? 'Credit Note' : 'Sales',
      number: invoice.number,
      date: invoice.issuedAt,
      narration: `Order ${order?.number ?? ''} · ${invoice.buyerName}`,
      partyLedger: 'Online Customers',
      taxable: invoice.taxableTotal,
      cgst: invoice.cgstTotal,
      sgst: invoice.sgstTotal,
      igst: invoice.igstTotal,
      charges: invoice.chargesTotal,
      total: invoice.grandTotal,
    };
    await this.integrations.runQuietly('tally', 'voucher.push', { voucher });
  }

  private async purchaseEvent(orderId: string, refund: boolean, refundAmount?: number): Promise<PurchaseEvent | null> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) return null;
    return {
      orderNumber: order.number,
      customerId: order.customerId,
      email: order.email,
      phone: order.phone,
      value: refund ? (refundAmount ?? order.refundedTotal) : order.grandTotal,
      tax: refund ? 0 : order.taxTotal,
      shipping: refund ? 0 : order.shippingTotal,
      coupon: order.couponCode,
      items: refund ? [] : order.items.map((i) => ({ id: i.sku, name: i.productName, brand: i.brandName, price: i.unitPrice, quantity: i.quantity })),
      occurredAt: new Date().toISOString(),
      refund,
    };
  }

  /** Active variants as feed items, with effective prices and stock. */
  async feedItems(): Promise<FeedVariant[]> {
    const [seo, products, merchant] = await Promise.all([
      this.settings.get('seo'),
      this.prisma.product.findMany({
        where: { status: 'ACTIVE' },
        include: { brand: true, images: { orderBy: { position: 'asc' } }, variants: { where: { status: 'ACTIVE' } } },
      }),
      this.integrations.resolve('merchant-center'),
    ]);
    const variants = products.flatMap((p) => p.variants);
    const prices = await this.pricing.effectivePrices(variants);
    const available = await this.stock.availability(variants.map((v) => v.id));
    const site = seo.siteUrl.replace(/\/+$/, '');
    const abs = (src: string) => (/^https?:\/\//.test(src) ? src : `${site}${src.startsWith('/') ? '' : '/'}${src}`);
    return products.flatMap((p) =>
      p.variants.map((v) => ({
        sku: v.sku,
        productSku: p.sku,
        title: `${p.brand.name} ${p.name}${v.colour ? ` - ${v.colour}` : ''}${v.size ? ` - ${v.size}` : ''}`.slice(0, 150),
        description: p.description,
        link: `${site}/products/${p.slug}?variant=${encodeURIComponent(v.sku)}`,
        images: p.images.map((i) => abs(i.url)),
        price: prices.get(v.id)?.price ?? v.price,
        listPrice: prices.get(v.id)?.listPrice ?? v.price,
        available: (available.get(v.id) ?? 0) > 0,
        brand: p.brand.name,
        colour: v.colour,
        size: v.size,
        category: str(merchant?.config['googleCategory']),
      })),
    );
  }

  async feedXml(): Promise<string> {
    const store = await this.settings.get('store');
    const seo = await this.settings.get('seo');
    return merchantFeedXml({ title: store.storeName, link: seo.siteUrl, items: await this.feedItems() });
  }
}
