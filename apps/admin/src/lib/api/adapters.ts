/*
 * Adapters between the BrightX API and the admin's record shapes.
 *
 * Each collection has a `load` (list), optionally `loadOne` (full record for detail pages),
 * and `create` / `update` / `remove` for plain form saves. Workflow steps that have their
 * own endpoints (ship an order, approve a return, adjust stock…) call the API directly from
 * the resource actions instead.
 *
 * Conventions: the API stores money in paise and the admin shows rupees; API enums are
 * UPPER_SNAKE and admin values are lower-kebab.
 */
import type { CollectionKey, Database } from '../db';
import type {
  Address,
  AdminNotification,
  AdminUser,
  Attribute,
  AuditLog,
  Brand,
  Campaign,
  Category,
  CmsPage,
  Coupon,
  Customer,
  GstRate,
  Integration,
  InventoryItem,
  LoyaltyRule,
  LoyaltyTier,
  LoyaltyTransaction,
  Note,
  NotificationTemplate,
  Order,
  Payment,
  Product,
  Redirect,
  ReturnRequest,
  Review,
  Role,
  SeoEntry,
  Shipment,
  ShippingCarrier,
  StockMovement,
  Warehouse,
} from '../types';
import { api, apiAll, ApiError, paise, rupees } from './client';

/* eslint-disable @typescript-eslint/no-explicit-any -- API payloads are mapped field by field */
type Raw = any;

/* ----------------------------- small helpers ----------------------------- */

/** PARTIALLY_SHIPPED → 'partially-shipped' */
export const low = <T extends string = string>(value: unknown): T =>
  String(value ?? '').toLowerCase().replace(/_/g, '-') as T;
/** 'partially-shipped' → PARTIALLY_SHIPPED */
export const up = (value: unknown): string => String(value ?? '').toUpperCase().replace(/-/g, '_');
const str = (value: unknown): string => (value === null || value === undefined ? '' : String(value));
const num = (value: unknown): number => Number(value ?? 0) || 0;
const iso = (value: unknown): string => (value ? new Date(value as string).toISOString() : '');
/** Empty form values become null, so optional API fields are cleared rather than set to ''. */
const nul = (value: unknown) => (value === '' || value === undefined ? null : value);
const date = (value: unknown) => (value ? new Date(value as string).toISOString() : null);
const uniq = (values: unknown[]) => [...new Set(values.filter(Boolean).map(String))];

type FieldMap = Record<string, string | [string, (value: any, all: Record<string, any>) => unknown]>;

/** Maps the admin fields present in `values` to an API body. Unknown fields are dropped. */
function toApi(values: Record<string, unknown>, map: FieldMap): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    const target = map[key];
    if (!target || value === undefined) continue;
    if (typeof target === 'string') out[target] = value;
    else out[target[0]] = target[1](value, values);
  }
  return out;
}

const hasAny = (body: Record<string, unknown>) => Object.keys(body).length > 0;

const address = (value: Raw): Address => ({
  id: value?.id,
  label: low(value?.label) || 'home',
  name: str(value?.name),
  line1: [value?.line1, value?.line2].filter(Boolean).join(', '),
  city: str(value?.city),
  state: str(value?.state),
  pincode: str(value?.pincode),
  phone: str(value?.phone),
});

/* -------------------------------- mappers -------------------------------- */

export const map = {
  product(p: Raw): Product {
    const variants = (p.variants ?? []).map((v: Raw) => ({
      id: v.id,
      sku: str(v.sku),
      title: str(v.title),
      colour: str(v.colour),
      size: str(v.size),
      price: rupees(v.price),
      mrp: rupees(v.mrp),
      cost: rupees(v.cost),
      status: low(v.status) || 'active',
    }));
    const first = variants[0];
    return {
      id: p.id,
      name: str(p.name),
      slug: str(p.slug),
      sku: str(p.sku),
      brandId: str(p.brandId),
      categoryId: str(p.categoryId),
      subcategory: str(p.subcategory),
      status: low(p.status),
      variantId: first?.id ?? '',
      price: first?.price ?? rupees(p.priceMin),
      mrp: first?.mrp ?? rupees(p.priceMax),
      cost: first?.cost ?? 0,
      variants,
      gstRateId: str(p.gstRateId),
      taxRate: num(p.gstRate?.rateBps) / 100,
      hsnCode: str(p.hsnCode),
      weight: num(p.weightGrams),
      sizeLabel: str(p.sizeLabel),
      colours: uniq(variants.map((v: Raw) => v.colour)),
      sizes: uniq(variants.map((v: Raw) => v.size || v.title)),
      tags: p.tags ?? [],
      badges: p.badges ?? [],
      highlights: p.highlights ?? [],
      image: p.images?.[0]?.url ?? '',
      images: (p.images ?? []).map((i: Raw) => ({ url: str(i.url), alt: str(i.alt) })),
      description: str(p.description),
      featured: Boolean(p.featured),
      rating: num(p.ratingAvg),
      reviewCount: num(p.reviewCount),
      stock: num(p.stock?.available),
      seoTitle: str(p.seoTitle),
      seoDescription: str(p.seoDescription),
      createdAt: iso(p.createdAt),
      updatedAt: iso(p.updatedAt),
    };
  },
  category(c: Raw): Category {
    return {
      id: c.id,
      name: str(c.name),
      slug: str(c.slug),
      parentId: str(c.parentId),
      tagline: str(c.tagline),
      description: str(c.description),
      status: low(c.status),
      sortOrder: num(c.sortOrder),
      showInMenu: Boolean(c.showInMenu),
      image: str(c.imageUrl),
      productCount: num(c.productCount),
      seoTitle: str(c.seoTitle),
      seoDescription: str(c.seoDescription),
      createdAt: iso(c.createdAt),
      updatedAt: iso(c.updatedAt),
    };
  },
  brand(b: Raw): Brand {
    return {
      id: b.id,
      name: str(b.name),
      slug: str(b.slug),
      country: str(b.country),
      founded: num(b.foundedYear),
      website: str(b.website),
      contactEmail: str(b.contactEmail),
      commission: num(b.commissionBps) / 100,
      tagline: str(b.tagline),
      description: str(b.description),
      image: str(b.imageUrl),
      status: low(b.status),
      featured: Boolean(b.featured),
      productCount: num(b.productCount),
      createdAt: iso(b.createdAt),
      updatedAt: iso(b.updatedAt),
    };
  },
  attribute(a: Raw): Attribute {
    return {
      id: a.id,
      name: str(a.name),
      code: str(a.code),
      type: low(a.type),
      values: a.values ?? [],
      filterable: Boolean(a.filterable),
      required: Boolean(a.required),
      categoryIds: (a.categories ?? []).map((c: Raw) => c.id),
      status: low(a.status),
      createdAt: iso(a.createdAt),
      updatedAt: iso(a.updatedAt),
    };
  },
  warehouse(w: Raw): Warehouse {
    return {
      id: w.id,
      code: str(w.code),
      name: str(w.name),
      type: low(w.type),
      address: str(w.addressLine),
      city: str(w.city),
      state: str(w.state),
      pincode: str(w.pincode),
      manager: str(w.managerName),
      phone: str(w.phone),
      capacity: num(w.capacity),
      cutoffTime: str(w.cutoffTime),
      isDefault: Boolean(w.isDefault),
      priority: num(w.priority),
      status: low(w.status),
      createdAt: iso(w.createdAt),
      updatedAt: iso(w.updatedAt),
    };
  },
  inventory(i: Raw): InventoryItem {
    return {
      id: i.id,
      productId: str(i.variant?.product?.id),
      variantId: str(i.variantId),
      sku: str(i.variant?.sku),
      variantTitle: str(i.variant?.title),
      warehouseId: str(i.warehouseId),
      onHand: num(i.onHand),
      reserved: num(i.reserved),
      reorderPoint: num(i.reorderPoint),
      reorderQty: num(i.reorderQty),
      bin: str(i.bin),
      cost: rupees(i.variant?.cost),
      createdAt: iso(i.createdAt ?? i.updatedAt),
      updatedAt: iso(i.updatedAt),
    };
  },
  movement(m: Raw): StockMovement {
    return {
      id: m.id,
      productId: str(m.variant?.product?.id),
      variantId: str(m.variantId),
      sku: str(m.variant?.sku),
      warehouseId: str(m.warehouseId),
      type: low(m.type),
      quantity: num(m.quantity),
      reference: str(m.reference),
      note: str(m.note),
      by: str(m.actorName),
      createdAt: iso(m.createdAt),
      updatedAt: iso(m.createdAt),
    };
  },
  customer(c: Raw): Customer {
    const first = c.addresses?.[0];
    return {
      id: c.id,
      name: str(c.name),
      email: str(c.email),
      phone: str(c.phone),
      gender: low(c.gender) || 'unspecified',
      birthday: c.birthday ? iso(c.birthday).slice(0, 10) : '',
      city: str(first?.city),
      state: str(first?.state),
      status: low(c.status),
      segment: low(c.segment),
      tierId: str(c.tierId),
      points: num(c.pointsBalance),
      totalSpent: rupees(c.totalSpent),
      ordersCount: num(c.ordersCount),
      marketingOptIn: Boolean(c.newsletterOptIn),
      smsOptIn: Boolean(c.smsOptIn),
      whatsappOptIn: Boolean(c.whatsappOptIn),
      registered: Boolean(c.userId),
      referralCode: str(c.referralCode),
      tags: c.tags ?? [],
      addresses: (c.addresses ?? []).map(address),
      notes: (c.notes ?? []).map(
        (n: Raw): Note => ({ id: n.id, text: str(n.body), by: str(n.authorName), at: iso(n.createdAt) }),
      ),
      source: low(c.source),
      createdAt: iso(c.createdAt),
      updatedAt: iso(c.updatedAt),
    };
  },
  order(o: Raw): Order {
    const events: Raw[] = o.events ?? [];
    return {
      id: o.id,
      number: str(o.number),
      customerId: str(o.customer?.id ?? o.customerId),
      customerName: str(o.customer?.name ?? o.shippingAddress?.name),
      email: str(o.email),
      channel: low(o.channel) || 'web',
      status: low(o.status),
      paymentStatus: low(o.paymentStatus),
      paymentMethod: low(o.paymentMethod),
      lines: (o.items ?? []).map((i: Raw) => ({
        id: i.id,
        productId: str(i.productId),
        variantId: str(i.variantId),
        name: str(i.productName),
        variantTitle: str(i.variantTitle),
        sku: str(i.sku),
        image: str(i.imageUrl),
        price: rupees(i.unitPrice),
        quantity: num(i.quantity),
      })),
      itemCount: num(o._count?.items ?? o.items?.length),
      subtotal: rupees(o.subtotal),
      discount: rupees(o.discountTotal),
      shipping: rupees(o.shippingTotal),
      codFee: rupees(o.codFee),
      giftWrapFee: rupees(o.giftWrapFee),
      pointsDiscount: rupees(o.pointsDiscount),
      tax: rupees(o.taxTotal),
      total: rupees(o.grandTotal),
      refunded: rupees(o.refundedTotal),
      couponCode: str(o.couponCode),
      warehouseId: str(o.warehouseId),
      shippingAddress: address(o.shippingAddress ?? {}),
      cancelReason: str(o.cancelReason),
      deliveredAt: iso(o.deliveredAt),
      timeline: events
        .filter((e) => e.label !== 'Note added')
        .map((e) => ({ at: iso(e.createdAt), label: str(e.label), by: str(e.actorName), note: e.note ?? undefined })),
      notes: events
        .filter((e) => e.label === 'Note added')
        .map((e) => ({ id: e.id, text: str(e.note), by: str(e.actorName), at: iso(e.createdAt) }))
        .reverse(),
      invoices: (o.invoices ?? []).map((i: Raw) => ({
        id: i.id,
        number: str(i.number),
        type: low(i.type),
        total: rupees(i.grandTotal),
        issuedAt: iso(i.issuedAt),
      })),
      tags: o.tags ?? [],
      createdAt: iso(o.placedAt ?? o.createdAt),
      updatedAt: iso(o.updatedAt ?? o.placedAt),
    };
  },
  payment(p: Raw): Payment {
    return {
      id: p.id,
      orderId: str(p.orderId),
      orderNumber: str(p.order?.number),
      customerId: '',
      gatewayId: str(p.provider),
      type: 'payment',
      method: low(p.method),
      amount: rupees(p.amount),
      refundedAmount: rupees(p.refundedAmount),
      fee: rupees(p.fee),
      status: low(p.status),
      reference: str(p.providerPaymentId ?? p.providerOrderId),
      reason: '',
      failureReason: str(p.failureReason),
      settledAt: iso(p.capturedAt),
      createdAt: iso(p.createdAt),
      updatedAt: iso(p.updatedAt),
    };
  },
  refund(r: Raw): Payment {
    return {
      id: r.id,
      orderId: str(r.orderId),
      orderNumber: str(r.order?.number),
      customerId: '',
      gatewayId: str(r.number),
      type: 'refund',
      method: low(r.method),
      amount: rupees(r.amount),
      refundedAmount: 0,
      fee: 0,
      status: low(r.status),
      reference: str(r.providerReference),
      reason: str(r.reason),
      failureReason: str(r.failureReason),
      settledAt: iso(r.processedAt),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    };
  },
  shipment(s: Raw): Shipment {
    return {
      id: s.id,
      orderId: str(s.orderId),
      orderNumber: str(s.order?.number),
      carrierId: str(s.carrierId),
      warehouseId: str(s.warehouseId),
      awb: str(s.awb),
      service: low(s.service),
      status: low(s.status),
      packages: num(s.packages),
      weight: num(s.weightGrams),
      cost: rupees(s.cost),
      codAmount: rupees(s.codAmount),
      eta: iso(s.eta),
      shippedAt: iso(s.shippedAt),
      deliveredAt: iso(s.deliveredAt),
      events: (s.events ?? []).map((e: Raw) => ({
        at: iso(e.occurredAt),
        status: low(e.status),
        location: str(e.location),
        description: str(e.description),
      })),
      createdAt: iso(s.createdAt),
      updatedAt: iso(s.updatedAt),
    };
  },
  return(r: Raw): ReturnRequest {
    return {
      id: r.id,
      number: str(r.number),
      orderId: str(r.orderId),
      orderNumber: str(r.order?.number),
      customerId: str(r.customerId),
      lines: (r.items ?? []).map((i: Raw) => ({
        productId: str(i.orderItem?.productId),
        name: [i.orderItem?.productName, i.orderItem?.variantTitle].filter(Boolean).join(' · '),
        quantity: num(i.quantity),
        price: rupees(i.orderItem?.unitPrice),
      })),
      reason: str(r.reason),
      resolution: low(r.resolution),
      status: low(r.status),
      refundAmount: rupees(r.refundAmount),
      condition: low(r.condition) || 'unknown',
      customerComment: str(r.customerComment),
      staffNote: str(r.staffNote),
      rejectionReason: str(r.rejectionReason),
      notes: r.staffNote ? [{ id: `${r.id}-note`, text: str(r.staffNote), by: 'Staff', at: iso(r.updatedAt) }] : [],
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    };
  },
  coupon(c: Raw): Coupon {
    const now = Date.now();
    const status: Coupon['status'] =
      c.status === 'DISABLED'
        ? 'disabled'
        : c.startsAt && new Date(c.startsAt).getTime() > now
          ? 'scheduled'
          : c.endsAt && new Date(c.endsAt).getTime() < now
            ? 'expired'
            : 'active';
    return {
      id: c.id,
      kind: low(c.kind),
      code: str(c.code),
      name: str(c.name),
      description: str(c.description),
      type: low(c.type),
      // Percentages are stored in basis points and fixed amounts in paise: both are /100.
      value: num(c.value) / 100,
      minOrder: rupees(c.minOrderAmount),
      maxDiscount: rupees(c.maxDiscount),
      usageLimit: num(c.usageLimit),
      perCustomerLimit: num(c.perCustomerLimit),
      used: num(c.usedCount),
      discountGiven: rupees(c.discountGiven),
      revenue: rupees(c.revenue),
      appliesTo: low(c.scope),
      categoryIds: (c.categories ?? []).map((x: Raw) => x.id ?? x),
      brandIds: (c.brands ?? []).map((x: Raw) => x.id ?? x),
      firstOrderOnly: Boolean(c.firstOrderOnly),
      combinable: Boolean(c.combinable),
      startsAt: iso(c.startsAt),
      endsAt: iso(c.endsAt),
      status,
      createdAt: iso(c.createdAt),
      updatedAt: iso(c.updatedAt),
    };
  },
  tier(t: Raw): LoyaltyTier {
    return {
      id: t.id,
      name: str(t.name),
      minSpend: rupees(t.minSpend),
      earnRate: num(t.pointsPer100),
      pointsExpiryMonths: num(t.pointsExpiryMonths),
      perks: t.perks ?? [],
      sortOrder: num(t.sortOrder),
      members: num(t.members),
      status: low(t.status),
      createdAt: iso(t.createdAt),
      updatedAt: iso(t.updatedAt),
    };
  },
  rule(r: Raw): LoyaltyRule {
    return {
      id: r.id,
      name: str(r.name),
      trigger: low(r.trigger),
      points: num(r.points),
      multiplier: num(r.multiplierBps) / 10_000,
      description: str(r.description),
      status: low(r.status),
      startsAt: iso(r.startsAt),
      endsAt: iso(r.endsAt),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    };
  },
  loyalty(t: Raw): LoyaltyTransaction {
    return {
      id: t.id,
      customerId: str(t.customerId),
      type: low(t.type),
      points: num(t.points),
      balanceAfter: num(t.balanceAfter),
      reason: str(t.reason),
      orderId: str(t.orderId),
      by: str(t.actorName),
      expiresAt: iso(t.expiresAt),
      createdAt: iso(t.createdAt),
      updatedAt: iso(t.createdAt),
    };
  },
  review(r: Raw): Review {
    return {
      id: r.id,
      productId: str(r.productId ?? r.product?.id),
      customerId: str(r.customerId ?? r.customer?.id),
      authorName: str(r.authorName ?? r.customer?.name),
      rating: num(r.rating),
      title: str(r.title),
      body: str(r.body),
      variantLabel: str(r.variantLabel),
      status: low(r.status),
      verifiedPurchase: Boolean(r.verifiedPurchase),
      helpful: num(r.helpfulCount),
      reply: str(r.reply),
      repliedAt: iso(r.repliedAt),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    };
  },
  seo(s: Raw): SeoEntry {
    return {
      id: s.id,
      path: str(s.path),
      entityType: low(s.entityType),
      name: str(s.name),
      metaTitle: str(s.metaTitle),
      metaDescription: str(s.metaDescription),
      canonical: str(s.canonical),
      robots: (str(s.robots) || 'index,follow') as SeoEntry['robots'],
      ogImage: str(s.ogImage),
      keywords: s.keywords ?? [],
      includeInSitemap: Boolean(s.includeInSitemap),
      createdAt: iso(s.createdAt),
      updatedAt: iso(s.updatedAt),
    };
  },
  redirect(r: Raw): Redirect {
    return {
      id: r.id,
      from: str(r.fromPath),
      to: str(r.toPath),
      type: String(r.statusCode ?? 301) as Redirect['type'],
      hits: num(r.hits),
      status: low(r.status),
      note: str(r.note),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    };
  },
  campaign(c: Raw): Campaign {
    return {
      id: c.id,
      name: str(c.name),
      channel: low(c.channel),
      status: low(c.status),
      segments: (c.audience?.segments ?? []).map(low),
      tierIds: c.audience?.tierIds ?? [],
      audienceTags: c.audience?.tags ?? [],
      subject: str(c.subject),
      content: str(c.body),
      templateName: str(c.templateName),
      couponCode: str(c.couponCode),
      url: str(c.url),
      scheduledAt: iso(c.scheduledAt),
      startedAt: iso(c.startedAt),
      completedAt: iso(c.completedAt),
      targeted: num(c.targeted),
      sent: num(c.sent),
      failed: num(c.failed),
      skipped: num(c.skipped),
      owner: str(c.createdBy),
      createdAt: iso(c.createdAt),
      updatedAt: iso(c.updatedAt),
    };
  },
  cms(p: Raw): CmsPage {
    return {
      id: p.id,
      title: str(p.title),
      slug: str(p.slug),
      type: low(p.type),
      status: low(p.status),
      author: str(p.authorName),
      excerpt: str(p.excerpt),
      sections: (p.sections ?? []).map((s: Raw, index: number) => ({
        id: str(s.id) || `section-${index + 1}`,
        type: s.type,
        visible: s.visible !== false,
        settings: s.settings ?? {},
      })),
      seoTitle: str(p.seoTitle),
      seoDescription: str(p.seoDescription),
      publishAt: iso(p.publishAt),
      createdAt: iso(p.createdAt),
      updatedAt: iso(p.updatedAt),
    };
  },
  integration(i: Raw): Integration {
    return {
      id: i.key,
      name: str(i.name),
      category: low(i.category),
      description: str(i.description),
      docsUrl: str(i.docsUrl),
      sandboxNotes: str(i.sandbox?.notes),
      webhookUrl: str(i.webhookUrl),
      fields: i.fields ?? [],
      operations: i.operations ?? [],
      enabled: Boolean(i.enabled),
      mode: low(i.mode) || 'sandbox',
      status: low(i.status),
      config: i.config ?? {},
      secrets: i.secrets ?? {},
      credentialError: str(i.credentialError),
      lastTestedAt: iso(i.lastTestedAt),
      lastTestMessage: str(i.lastTestMessage),
      lastSyncAt: iso(i.lastSyncAt),
      lastError: str(i.lastError),
      updatedBy: str(i.updatedByName),
      createdAt: iso(i.updatedAt),
      updatedAt: iso(i.updatedAt),
    };
  },
  carrier(c: Raw): ShippingCarrier {
    return {
      id: c.id,
      name: str(c.name),
      code: str(c.code),
      trackingUrl: str(c.trackingUrl),
      services: (c.services ?? []).map(low),
      codSupported: Boolean(c.codSupported),
      maxWeightKg: num(c.maxWeightGrams) / 1000,
      baseRate: rupees(c.baseRate),
      ratePer500g: rupees(c.ratePer500g),
      codFee: rupees(c.codFee),
      priority: num(c.priority),
      status: c.status === 'ACTIVE' ? 'enabled' : 'disabled',
      createdAt: iso(c.createdAt),
      updatedAt: iso(c.updatedAt),
    };
  },
  template(t: Raw): NotificationTemplate {
    return {
      id: t.id,
      name: str(t.name),
      event: str(t.event),
      channel: low(t.channel),
      locale: str(t.locale) || 'en-IN',
      subject: str(t.subject),
      body: str(t.body),
      status: low(t.status),
      createdAt: iso(t.createdAt),
      updatedAt: iso(t.updatedAt),
    };
  },
  user(u: Raw): AdminUser {
    return {
      id: u.id,
      name: str(u.name),
      email: str(u.email),
      phone: str(u.phone),
      roleId: str(u.roleId),
      department: str(u.department),
      status: low(u.status),
      twoFactor: Boolean(u.twoFactorEnabled),
      lastActiveAt: iso(u.lastLoginAt),
      createdAt: iso(u.createdAt),
      updatedAt: iso(u.updatedAt),
    };
  },
  role(r: Raw): Role {
    return {
      id: r.id,
      name: str(r.name),
      description: str(r.description),
      permissions: r.permissions ?? {},
      system: Boolean(r.isSystem),
      userCount: num(r.userCount),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    };
  },
  audit(a: Raw): AuditLog {
    const changes = Array.isArray(a.changes)
      ? a.changes
      : a.changes && typeof a.changes === 'object'
        ? Object.entries(a.changes).map(([field, value]: [string, Raw]) => ({
            field,
            from: str(value?.from),
            to: str(value?.to ?? value),
          }))
        : [];
    return {
      id: a.id,
      actorId: str(a.actorId),
      actorName: str(a.actorName) || 'System',
      action: str(a.action),
      resource: str(a.resource),
      recordId: str(a.resourceId),
      recordLabel: str(a.label),
      changes: changes.map((c: Raw) => ({ field: str(c.field), from: str(c.from), to: str(c.to) })),
      ip: str(a.ip),
      createdAt: iso(a.createdAt),
      updatedAt: iso(a.createdAt),
    };
  },
  gstRate(g: Raw): GstRate {
    return { id: g.id, name: str(g.name), rate: num(g.rateBps) / 100 };
  },
  notification(n: Raw): AdminNotification {
    const event = str(n.event);
    const kind: AdminNotification['kind'] = event.startsWith('return')
      ? 'return'
      : event.startsWith('review')
        ? 'review'
        : event.includes('stock')
          ? 'stock'
          : event.startsWith('payment') || event.startsWith('refund')
            ? 'payment'
            : event.startsWith('integration')
              ? 'integration'
              : 'order';
    return {
      id: n.id,
      kind,
      title: str(n.subject),
      body: str(n.body),
      href: str(n.href) || '/',
      at: iso(n.createdAt),
      read: Boolean(n.readAt),
    };
  },
};

/* ---------------------------- API field maps ---------------------------- */

const CATEGORY: FieldMap = {
  name: 'name',
  slug: 'slug',
  parentId: ['parentId', nul],
  tagline: 'tagline',
  description: 'description',
  image: ['imageUrl', nul],
  status: ['status', up],
  sortOrder: 'sortOrder',
  showInMenu: 'showInMenu',
  seoTitle: 'seoTitle',
  seoDescription: 'seoDescription',
};

const BRAND: FieldMap = {
  name: 'name',
  slug: 'slug',
  country: 'country',
  founded: ['foundedYear', (v) => (v ? Number(v) : null)],
  website: ['website', nul],
  contactEmail: ['contactEmail', nul],
  commission: ['commissionBps', (v) => Math.round(Number(v || 0) * 100)],
  tagline: 'tagline',
  description: 'description',
  image: ['imageUrl', nul],
  status: ['status', up],
  featured: 'featured',
};

const ATTRIBUTE: FieldMap = {
  name: 'name',
  code: 'code',
  type: ['type', up],
  values: 'values',
  filterable: 'filterable',
  required: 'required',
  status: ['status', up],
  categoryIds: 'categoryIds',
};

const WAREHOUSE: FieldMap = {
  code: 'code',
  name: 'name',
  type: ['type', up],
  address: 'addressLine',
  city: 'city',
  state: 'state',
  pincode: 'pincode',
  manager: 'managerName',
  phone: 'phone',
  capacity: 'capacity',
  cutoffTime: 'cutoffTime',
  isDefault: 'isDefault',
  priority: 'priority',
  status: ['status', up],
};

const PRODUCT: FieldMap = {
  name: 'name',
  slug: 'slug',
  sku: 'sku',
  brandId: 'brandId',
  categoryId: 'categoryId',
  subcategory: 'subcategory',
  gstRateId: ['gstRateId', nul],
  hsnCode: 'hsnCode',
  status: ['status', up],
  featured: 'featured',
  description: 'description',
  highlights: 'highlights',
  badges: 'badges',
  tags: 'tags',
  sizeLabel: 'sizeLabel',
  weight: ['weightGrams', (v) => Math.round(Number(v || 0))],
  seoTitle: 'seoTitle',
  seoDescription: 'seoDescription',
  image: [
    'images',
    (url: string, all) => {
      const rest = ((all.images as { url: string; alt: string }[] | undefined) ?? []).slice(1);
      return url ? [{ url, alt: String(all.name ?? '') }, ...rest] : rest;
    },
  ],
};

const VARIANT_PRICES: FieldMap = { price: ['price', paise], mrp: ['mrp', paise], cost: ['cost', paise] };

const CUSTOMER: FieldMap = {
  name: 'name',
  phone: ['phone', nul],
  gender: ['gender', up],
  birthday: ['birthday', date],
  status: ['status', up],
  segment: ['segment', up],
  source: ['source', up],
  tierId: ['tierId', nul],
  tags: 'tags',
  marketingOptIn: 'newsletterOptIn',
  smsOptIn: 'smsOptIn',
  whatsappOptIn: 'whatsappOptIn',
};

const COUPON: FieldMap = {
  kind: ['kind', up],
  code: ['code', (v) => (v ? String(v).toUpperCase() : undefined)],
  name: 'name',
  description: 'description',
  type: ['type', up],
  value: ['value', (v, all) => (all.type === 'free-shipping' ? 0 : Math.round(Number(v || 0) * 100))],
  minOrder: ['minOrderAmount', paise],
  maxDiscount: ['maxDiscount', paise],
  usageLimit: 'usageLimit',
  perCustomerLimit: 'perCustomerLimit',
  appliesTo: ['scope', up],
  categoryIds: 'categoryIds',
  brandIds: 'brandIds',
  firstOrderOnly: 'firstOrderOnly',
  combinable: 'combinable',
  startsAt: ['startsAt', date],
  endsAt: ['endsAt', date],
  status: ['status', (v) => (v === 'disabled' ? 'DISABLED' : 'ACTIVE')],
};

const TIER: FieldMap = {
  name: 'name',
  minSpend: ['minSpend', paise],
  earnRate: 'pointsPer100',
  pointsExpiryMonths: 'pointsExpiryMonths',
  perks: 'perks',
  sortOrder: 'sortOrder',
  status: ['status', up],
};

const RULE: FieldMap = {
  name: 'name',
  trigger: ['trigger', up],
  points: 'points',
  multiplier: ['multiplierBps', (v) => Math.round(Number(v || 1) * 10_000)],
  description: 'description',
  status: ['status', up],
  startsAt: ['startsAt', date],
  endsAt: ['endsAt', date],
};

const SEO: FieldMap = {
  path: 'path',
  entityType: ['entityType', up],
  name: 'name',
  metaTitle: 'metaTitle',
  metaDescription: 'metaDescription',
  canonical: ['canonical', nul],
  robots: 'robots',
  ogImage: ['ogImage', nul],
  keywords: 'keywords',
  includeInSitemap: 'includeInSitemap',
};

const REDIRECT: FieldMap = {
  from: 'fromPath',
  to: 'toPath',
  type: ['statusCode', Number],
  status: ['status', up],
  note: 'note',
};

const CAMPAIGN: FieldMap = {
  name: 'name',
  channel: ['channel', up],
  subject: 'subject',
  content: 'body',
  templateName: ['templateName', nul],
  couponCode: ['couponCode', nul],
  url: ['url', nul],
  segments: [
    'audience',
    (segments: string[], all) => ({
      segments: (segments ?? []).map(up),
      tierIds: all.tierIds ?? [],
      tags: all.audienceTags ?? [],
    }),
  ],
};

const CMS: FieldMap = {
  title: 'title',
  slug: 'slug',
  type: ['type', up],
  status: ['status', up],
  excerpt: 'excerpt',
  sections: 'sections',
  author: 'authorName',
  seoTitle: 'seoTitle',
  seoDescription: 'seoDescription',
  publishAt: ['publishAt', date],
};

const CARRIER: FieldMap = {
  name: 'name',
  code: 'code',
  trackingUrl: ['trackingUrl', nul],
  services: ['services', (v: string[]) => (v ?? []).map(up)],
  codSupported: 'codSupported',
  maxWeightKg: ['maxWeightGrams', (v) => Math.round(Number(v || 0) * 1000)],
  baseRate: ['baseRate', paise],
  ratePer500g: ['ratePer500g', paise],
  codFee: ['codFee', paise],
  priority: 'priority',
  status: ['status', (v) => (v === 'enabled' ? 'ACTIVE' : 'INACTIVE')],
};

const TEMPLATE: FieldMap = {
  name: 'name',
  event: 'event',
  channel: ['channel', up],
  locale: 'locale',
  subject: 'subject',
  body: 'body',
  status: ['status', up],
};

const USER: FieldMap = {
  name: 'name',
  email: 'email',
  phone: ['phone', nul],
  roleId: 'roleId',
  department: 'department',
  status: ['status', up],
  twoFactor: 'twoFactorEnabled',
  password: 'password',
};

const ROLE: FieldMap = { name: 'name', description: 'description', permissions: 'permissions' };

/* -------------------------------- adapters ------------------------------- */

export interface Adapter<T = any> {
  load: () => Promise<T[]>;
  loadOne?: (id: string) => Promise<T>;
  create?: (values: Record<string, unknown>) => Promise<T>;
  update?: (id: string, patch: Record<string, unknown>, before: T) => Promise<unknown>;
  remove?: (id: string, before: T) => Promise<unknown>;
}

/** A plain REST collection: GET/POST on `path`, GET/PATCH/DELETE on `path/:id`. */
/** Resources the API only exposes as a list (no GET /:id). */
const LIST_ONLY = new Set(['/carriers', '/loyalty/tiers', '/loyalty/rules', '/seo/entries', '/seo/redirects']);

function rest<T>(path: string, mapper: (raw: Raw) => T, fields: FieldMap, listQuery = {}): Adapter<T> {
  return {
    load: async () => (await apiAll<Raw>(path, listQuery)).map(mapper),
    loadOne: async (id) => {
      try {
        if (LIST_ONLY.has(path)) throw new ApiError('List only', 404);
        return mapper(await api<Raw>(`${path}/${id}`));
      } catch (error) {
        // Some resources only have a list endpoint: find the record there instead.
        if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 405)) throw error;
        const row = (await apiAll<Raw>(path, listQuery)).find((r) => r.id === id);
        if (!row) throw error;
        return mapper(row);
      }
    },
    create: async (values) => mapper(await api<Raw>(path, { method: 'POST', body: toApi(values, fields) })),
    update: async (id, patch) => {
      const body = toApi(patch, fields);
      if (hasAny(body)) await api(`${path}/${id}`, { method: 'PATCH', body });
    },
    remove: (id) => api(`${path}/${id}`, { method: 'DELETE' }),
  };
}

const readOnly = <T>(path: string, mapper: (raw: Raw) => T, query = {}, max?: number): Adapter<T> => ({
  load: async () => (await apiAll<Raw>(path, query, max)).map(mapper),
});

export const ADAPTERS: Record<CollectionKey, Adapter> = {
  products: {
    load: async () => (await apiAll<Raw>('/products')).map(map.product),
    loadOne: async (id) => map.product(await api<Raw>(`/products/${id}`)),
    create: async (values) => {
      const body = toApi(values, PRODUCT);
      body.variants = [
        {
          sku: String(values.sku ?? ''),
          title: String(values.sizeLabel || 'Standard'),
          price: paise(values.price),
          mrp: paise(values.mrp || values.price),
          cost: paise(values.cost),
          weightGrams: Math.round(Number(values.weight || 0)) || undefined,
        },
      ];
      return map.product(await api<Raw>('/products', { method: 'POST', body }));
    },
    update: async (id, patch, before: Product) => {
      // `images` is not an API field by itself: it lets the `image` mapping keep the other photos.
      const body = toApi({ images: before.images, ...patch }, PRODUCT);
      if (hasAny(body)) await api(`/products/${id}`, { method: 'PATCH', body });
      const prices = toApi(patch, VARIANT_PRICES);
      if (hasAny(prices) && before.variantId) {
        await api(`/products/${id}/variants/${before.variantId}`, {
          method: 'PATCH',
          body: { ...prices, priceChangeReason: String(patch.priceChangeReason ?? 'Updated in admin') },
        });
      }
    },
    remove: (id) => api(`/products/${id}`, { method: 'DELETE' }),
  },
  categories: rest('/categories', map.category, CATEGORY),
  brands: rest('/brands', map.brand, BRAND),
  attributes: rest('/attributes', map.attribute, ATTRIBUTE),
  warehouses: rest('/warehouses', map.warehouse, WAREHOUSE),
  inventory: {
    load: async () => (await apiAll<Raw>('/inventory')).map(map.inventory),
    // A new stock record is opened by receiving its first units.
    create: async (values) => {
      const variantId = String(values.variantId);
      const warehouseId = String(values.warehouseId);
      const item = await api<Raw>('/inventory/adjustments', {
        method: 'POST',
        body: {
          variantId,
          warehouseId,
          quantity: Number(values.onHand),
          type: 'RECEIPT',
          reference: 'Opening stock',
          reason: 'Opening stock',
        },
      });
      await api(`/inventory/${item.id}`, {
        method: 'PATCH',
        body: {
          reorderPoint: Number(values.reorderPoint ?? 0),
          reorderQty: Number(values.reorderQty ?? 0),
          bin: String(values.bin ?? ''),
        },
      });
      const page = await api<{ data: Raw[] }>('/inventory', { query: { variantId, warehouseId } });
      return map.inventory(page.data[0] ?? item);
    },
    update: async (id, patch) => {
      const body = toApi(patch, { reorderPoint: 'reorderPoint', reorderQty: 'reorderQty', bin: 'bin' });
      if (hasAny(body)) await api(`/inventory/${id}`, { method: 'PATCH', body });
    },
  },
  movements: readOnly('/inventory/movements', map.movement, {}, 1000),
  customers: {
    load: async () => (await apiAll<Raw>('/customers')).map(map.customer),
    loadOne: async (id) => map.customer(await api<Raw>(`/customers/${id}`)),
    update: async (id, patch) => {
      const body = toApi(patch, CUSTOMER);
      if (hasAny(body)) await api(`/customers/${id}`, { method: 'PATCH', body });
    },
  },
  orders: {
    load: async () => (await apiAll<Raw>('/orders')).map(map.order),
    loadOne: async (id) => map.order(await api<Raw>(`/orders/${id}`)),
    update: async (id, patch) => {
      if (patch.tags) await api(`/orders/${id}/tags`, { method: 'PUT', body: { tags: patch.tags } });
    },
  },
  payments: {
    load: async () => {
      const [payments, refunds] = await Promise.all([apiAll<Raw>('/payments'), apiAll<Raw>('/refunds')]);
      return [...payments.map(map.payment), ...refunds.map(map.refund)];
    },
  },
  shipments: readOnly('/shipments', map.shipment),
  returns: {
    load: async () => (await apiAll<Raw>('/returns')).map(map.return),
    loadOne: async (id) => map.return(await api<Raw>(`/returns/${id}`)),
  },
  coupons: rest('/coupons', map.coupon, COUPON),
  'loyalty-tiers': rest('/loyalty/tiers', map.tier, TIER),
  'loyalty-rules': rest('/loyalty/rules', map.rule, RULE),
  loyalty: {
    load: async () => (await apiAll<Raw>('/loyalty/transactions', {}, 1000)).map(map.loyalty),
    // A manual adjustment: the API writes the ledger entry, so return the newest one.
    create: async (values) => {
      const customerId = String(values.customerId);
      await api('/loyalty/adjustments', {
        method: 'POST',
        body: { customerId, points: Number(values.points), reason: String(values.reason ?? '') },
      });
      const page = await api<{ data: Raw[] }>('/loyalty/transactions', { query: { customerId, pageSize: 1 } });
      return map.loyalty(page.data[0]);
    },
  },
  reviews: {
    load: async () => (await apiAll<Raw>('/reviews')).map(map.review),
    update: async (id, patch) => {
      if (patch.status) await api(`/reviews/${id}/status`, { method: 'PATCH', body: { status: up(patch.status) } });
      if (typeof patch.reply === 'string' && patch.reply.trim())
        await api(`/reviews/${id}/reply`, { method: 'POST', body: { reply: patch.reply } });
    },
    remove: (id) => api(`/reviews/${id}`, { method: 'DELETE' }),
  },
  seo: rest('/seo/entries', map.seo, SEO),
  redirects: rest('/seo/redirects', map.redirect, REDIRECT),
  campaigns: rest('/marketing/campaigns', map.campaign, CAMPAIGN),
  cms: rest('/cms/pages', map.cms, CMS),
  integrations: {
    load: async () => (await api<Raw[]>('/integrations')).map(map.integration),
    loadOne: async (key) => map.integration(await api<Raw>(`/integrations/${key}`)),
    update: async (key, patch) => {
      const body: Record<string, unknown> = {};
      if (patch.enabled !== undefined) body.enabled = patch.enabled;
      if (patch.mode !== undefined) body.mode = up(patch.mode);
      if (patch.config !== undefined) body.config = patch.config;
      if (patch.secrets !== undefined) body.secrets = patch.secrets;
      if (hasAny(body)) await api(`/integrations/${key}`, { method: 'PATCH', body });
    },
  },
  'shipping-carriers': rest('/carriers', map.carrier, CARRIER),
  'notification-templates': rest('/notifications/templates', map.template, TEMPLATE),
  users: {
    ...rest('/users', map.user, USER),
    // A new member without a password gets a temporary one, returned once.
    create: async (values) => {
      const raw = await api<Raw>('/users', { method: 'POST', body: toApi(values, USER) });
      return { ...map.user(raw), temporaryPassword: raw.temporaryPassword };
    },
  },
  roles: rest('/roles', map.role, ROLE),
  'audit-logs': readOnly('/audit-logs', map.audit, {}, 500),
  'gst-rates': { load: async () => (await apiAll<Raw>('/gst/rates')).map(map.gstRate) },
};

/** Collections each screen needs; everything else loads when first used. */
export const DEPENDENCIES: Partial<Record<CollectionKey, CollectionKey[]>> = {
  products: ['categories', 'brands', 'gst-rates', 'inventory', 'warehouses'],
  categories: ['products'],
  brands: ['products'],
  attributes: ['categories'],
  inventory: ['products', 'warehouses'],
  movements: ['products', 'warehouses'],
  warehouses: ['inventory'],
  customers: ['loyalty-tiers', 'orders'],
  orders: ['customers', 'products', 'warehouses', 'shipments', 'shipping-carriers', 'payments', 'returns', 'loyalty-tiers'],
  payments: ['orders', 'customers'],
  shipments: ['orders', 'shipping-carriers', 'warehouses', 'customers'],
  returns: ['orders', 'customers', 'products'],
  coupons: ['categories', 'brands'],
  'loyalty-tiers': ['customers'],
  loyalty: ['customers', 'orders'],
  reviews: ['products', 'customers'],
  seo: ['products', 'categories'],
  campaigns: ['coupons', 'loyalty-tiers'],
  users: ['roles'],
  roles: ['users'],
  'audit-logs': ['users'],
};

/* -------------------------- settings and inbox --------------------------- */

/** Config keys stored in paise, shown in rupees. */
const MONEY_KEYS = new Set([
  'codLimit',
  'codFee',
  'freeShippingThreshold',
  'flatShippingRate',
  'expressShippingFee',
  'giftWrapFee',
  'minOrderValue',
  'pointValuePaise',
]);

export async function loadSettings(): Promise<Database['settings']> {
  const raw = await api<Record<string, Record<string, unknown>>>('/config');
  return Object.fromEntries(
    Object.entries(raw).map(([group, values]) => [
      group,
      Object.fromEntries(
        Object.entries(values ?? {}).map(([key, value]) => [
          key,
          MONEY_KEYS.has(key) && typeof value === 'number' ? rupees(value) : value,
        ]),
      ),
    ]),
  );
}

export async function saveSettingsGroup(group: string, values: Record<string, unknown>) {
  const body = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, MONEY_KEYS.has(key) ? paise(value) : value]),
  );
  await api(`/config/${group}`, { method: 'PATCH', body });
}

export async function loadInbox(): Promise<AdminNotification[]> {
  const page = await api<{ data: Raw[] }>('/notifications/inbox', { query: { pageSize: 30 } });
  return (page.data ?? []).map(map.notification);
}
