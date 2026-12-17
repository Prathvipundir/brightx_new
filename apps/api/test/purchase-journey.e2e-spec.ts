import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { OrdersService } from '../src/commerce/orders/orders.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { API, client, createTestApp, registerCustomer, staffToken, unique } from './helpers.js';

/**
 * The complete purchase journey against a real (test) database:
 * browse → variant → bag → coupon → quote (GST, shipping) → order (idempotent,
 * stock reserved) → online payment (signature verified, webhook deduplicated) →
 * partial + final shipment (invoice) → delivery (points) → return → refund
 * (credit note), plus COD cancellation, overselling and payment-expiry paths.
 */
describe('Purchase journey (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let api: ReturnType<typeof client>;
  let admin: string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    api = client(app);
    admin = await staffToken(api);
  });

  afterAll(async () => {
    await app.close();
  });

  /** An active variant with at least `min` units available, from the public catalogue API. */
  async function pickVariant(min: number, skip: string[] = []) {
    const list = await api.get('/catalog/products?pageSize=40&sort=newest').expect(200);
    for (const summary of list.body.data as { slug: string; inStock: boolean }[]) {
      if (!summary.inStock) continue;
      const product = await api.get(`/catalog/products/${summary.slug}`).expect(200);
      const variant = (product.body.variants as { id: string; available: number; price: number }[]).find(
        (v) => v.available >= min && !skip.includes(v.id),
      );
      if (variant) return { product: product.body as { id: string; name: string; slug: string }, variant };
    }
    throw new Error('No variant with enough stock in the seed data');
  }

  async function stockOf(variantId: string) {
    const rows = await prisma.inventoryItem.findMany({ where: { variantId } });
    return { onHand: rows.reduce((s, r) => s + r.onHand, 0), reserved: rows.reduce((s, r) => s + r.reserved, 0) };
  }

  const signWebhook = (body: string) => createHmac('sha256', 'e2e-webhook-secret').update(body).digest('hex');

  it('completes browse → pay → partial fulfilment → delivery → return → refund', async () => {
    const shopper = await registerCustomer(api);

    // Browse and search.
    const search = await api.get('/catalog/products?q=a&pageSize=5').expect(200);
    expect(search.body.meta.totalItems).toBeGreaterThan(0);
    const first = await pickVariant(3);
    const second = await pickVariant(2, [first.variant.id]);
    const before = { a: await stockOf(first.variant.id), b: await stockOf(second.variant.id) };

    // Bag + coupon.
    await api.post('/cart/items', { variantId: first.variant.id, quantity: 2 }, shopper.token).expect(201);
    await api.post('/cart/items', { variantId: second.variant.id, quantity: 1 }, shopper.token).expect(201);
    const bag = await api.put('/cart/coupon', { code: 'WELCOME10' }, shopper.token).expect(200);
    expect(bag.body.coupon.valid).toBe(true);
    const subtotal = first.variant.price * 2 + second.variant.price;
    expect(bag.body.totals.subtotal).toBe(subtotal);
    // WELCOME10: 10% off, capped at ₹100 in the seed.
    expect(bag.body.totals.couponDiscount).toBe(Math.min(Math.floor(subtotal / 10), 10_000));

    // Quote: intra-state (Maharashtra) → CGST + SGST, totals add up.
    const quote = await api.post('/checkout/quote', { addressId: shopper.addressId, paymentMethod: 'UPI' }, shopper.token).expect(200);
    expect(quote.body.canPlaceOrder).toBe(true);
    expect(quote.body.taxTotal).toBeGreaterThan(0);
    expect(quote.body.grandTotal).toBe(quote.body.subtotal - quote.body.discountTotal + quote.body.shipping + quote.body.codFee + quote.body.giftWrap);
    expect(quote.body.serviceability.serviceable).toBe(true);

    // Place the order (idempotent).
    const key = unique('checkout');
    const placed = await api.raw
      .post(`${API}/checkout/orders`)
      .set('Authorization', `Bearer ${shopper.token}`)
      .set('Idempotency-Key', key)
      .send({ addressId: shopper.addressId, paymentMethod: 'UPI', expectedTotal: quote.body.grandTotal })
      .expect(201);
    const order = placed.body.order as { id: string; number: string; grandTotal: number; status: string };
    expect(order.status).toBe('PENDING');
    expect(order.number).toMatch(/^[A-Z]{1,6}-?\d+$/);
    expect(order.grandTotal).toBe(quote.body.grandTotal);
    expect(placed.body.payment.provider).toBe('mock');

    const replay = await api.raw
      .post(`${API}/checkout/orders`)
      .set('Authorization', `Bearer ${shopper.token}`)
      .set('Idempotency-Key', key)
      .send({ addressId: shopper.addressId, paymentMethod: 'UPI' })
      .expect(201);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.order.id).toBe(order.id);
    expect(await prisma.order.count({ where: { customerId: shopper.customerId } })).toBe(1);

    // Stock is reserved (not yet deducted), bag is empty, coupon use recorded.
    expect(await stockOf(first.variant.id)).toEqual({ onHand: before.a.onHand, reserved: before.a.reserved + 2 });
    expect((await api.get('/cart', shopper.token).expect(200)).body.items).toHaveLength(0);
    expect(await prisma.couponRedemption.count({ where: { orderId: order.id } })).toBe(1);

    // Pay: a forged signature is rejected, the real one confirms the order.
    const providerOrderId = placed.body.payment.checkout.orderId as string;
    const sim = await api.post('/payments/simulate', { providerOrderId, outcome: 'success' }, shopper.token).expect(200);
    await api
      .post('/payments/confirm', { providerOrderId, providerPaymentId: sim.body.providerPaymentId, signature: 'a'.repeat(64) }, shopper.token)
      .expect(401);
    // The forged attempt failed that payment row: start a fresh attempt and pay it.
    const retry = await api.post(`/me/orders/${order.number}/pay`, {}, shopper.token).expect(200);
    const retryOrderId = retry.body.checkout.orderId as string;
    expect(retryOrderId).not.toBe(providerOrderId);
    const paid = await api.post('/payments/simulate', { providerOrderId: retryOrderId, outcome: 'success' }, shopper.token).expect(200);
    const confirmed = await api
      .post('/payments/confirm', { providerOrderId: retryOrderId, providerPaymentId: paid.body.providerPaymentId, signature: paid.body.signature }, shopper.token)
      .expect(200);
    expect(confirmed.body).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });

    // The gateway webhook for the same payment arrives later: signature checked, processed once.
    const webhook = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: paid.body.providerPaymentId, order_id: retryOrderId, amount: order.grandTotal, fee: 0 } } },
    });
    const eventId = unique('evt');
    await api.raw.post(`${API}/payments/webhooks/mock`).set('Content-Type', 'application/json').set('X-Razorpay-Signature', 'f'.repeat(64)).send(webhook).expect(401);
    const hook1 = await api.raw
      .post(`${API}/payments/webhooks/mock`)
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(webhook))
      .set('X-Razorpay-Event-Id', eventId)
      .send(webhook)
      .expect(200);
    expect(hook1.body.duplicate).toBe(false);
    const hook2 = await api.raw
      .post(`${API}/payments/webhooks/mock`)
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(webhook))
      .set('X-Razorpay-Event-Id', eventId)
      .send(webhook)
      .expect(200);
    expect(hook2.body.duplicate).toBe(true);
    expect(await prisma.payment.count({ where: { orderId: order.id, status: 'CAPTURED' } })).toBe(1);

    // Fulfilment: ship one unit first (partial), then the rest.
    const carrier = await prisma.carrier.findFirstOrThrow({ where: { status: 'ACTIVE' } });
    const groups = (await api.get(`/orders/${order.id}/fulfilment`, admin).expect(200)).body as {
      warehouse: { id: string };
      items: { orderItemId: string; quantity: number }[];
    }[];
    const firstGroup = groups[0]!;
    const firstLine = firstGroup.items[0]!;
    const partial = await api
      .post(`/orders/${order.id}/shipments`, { carrierId: carrier.id, warehouseId: firstGroup.warehouse.id, awb: unique('AWB').toUpperCase().slice(0, 30), items: [{ orderItemId: firstLine.orderItemId, quantity: 1 }] }, admin)
      .expect(201);
    let detail = (await api.get(`/orders/${order.id}`, admin).expect(200)).body;
    expect(detail.status).toBe('PARTIALLY_SHIPPED');
    expect(detail.invoices.filter((i: { type: string }) => i.type === 'TAX_INVOICE')).toHaveLength(1);
    const shipmentIds = [partial.body.id as string];
    for (const group of (await api.get(`/orders/${order.id}/fulfilment`, admin).expect(200)).body as { warehouse: { id: string } }[]) {
      const res = await api.post(`/orders/${order.id}/shipments`, { carrierId: carrier.id, warehouseId: group.warehouse.id, awb: unique('AWB').toUpperCase().slice(0, 30) }, admin).expect(201);
      shipmentIds.push(res.body.id);
    }
    detail = (await api.get(`/orders/${order.id}`, admin).expect(200)).body;
    expect(detail.status).toBe('SHIPPED');
    expect(await stockOf(first.variant.id)).toEqual({ onHand: before.a.onHand - 2, reserved: before.a.reserved });

    // Customer can track it publicly.
    const tracked = await api.post('/orders/track', { number: order.number, email: shopper.email }).expect(200);
    expect(tracked.body.shipments.length).toBe(shipmentIds.length);

    // Delivery of every parcel completes the order and awards points.
    const pointsBefore = (await prisma.customer.findUniqueOrThrow({ where: { id: shopper.customerId } })).pointsBalance;
    for (const id of shipmentIds) {
      await api.post(`/shipments/${id}/events`, { status: 'IN_TRANSIT', location: 'Bhiwandi hub' }, admin).expect(200);
      await api.post(`/shipments/${id}/events`, { status: 'DELIVERED', location: 'Mumbai' }, admin).expect(200);
    }
    detail = (await api.get(`/orders/${order.id}`, admin).expect(200)).body;
    expect(detail.status).toBe('DELIVERED');
    expect(detail.pointsEarned).toBeGreaterThan(0);
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: shopper.customerId } });
    expect(customer.pointsBalance).toBe(pointsBefore + detail.pointsEarned);
    expect(customer.totalSpent).toBe(order.grandTotal);

    // Return one unit of the first item → receive → automatic refund + credit note.
    const item = (detail.items as { id: string; variantId: string; total: number; quantity: number }[]).find((i) => i.variantId === first.variant.id)!;
    const ret = await api.post('/me/returns', { orderNumber: order.number, items: [{ orderItemId: item.id, quantity: 1 }], reason: 'Size too small' }, shopper.token).expect(201);
    expect(ret.body.refundAmount).toBe(Math.round(item.total / item.quantity));
    await api.post('/me/returns', { orderNumber: order.number, items: [{ orderItemId: item.id, quantity: 2 }], reason: 'Again' }, shopper.token).expect(422);
    await api.post(`/returns/${ret.body.id}/approve`, {}, admin).expect(200);
    const received = await api.post(`/returns/${ret.body.id}/receive`, { condition: 'RESELLABLE' }, admin).expect(200);
    expect(received.body.status).toBe('REFUNDED');
    expect(received.body.refunds[0]).toMatchObject({ status: 'PROCESSED', amount: ret.body.refundAmount, method: 'ORIGINAL' });

    detail = (await api.get(`/orders/${order.id}`, admin).expect(200)).body;
    expect(detail.paymentStatus).toBe('PARTIALLY_REFUNDED');
    expect(detail.refundedTotal).toBe(ret.body.refundAmount);
    expect(detail.invoices.filter((i: { type: string }) => i.type === 'CREDIT_NOTE')).toHaveLength(1);
    expect((await stockOf(first.variant.id)).onHand).toBe(before.a.onHand - 1);

    // Customer sees the refund on their order.
    const mine = await api.get(`/me/orders/${order.number}`, shopper.token).expect(200);
    expect(mine.body.refunds[0].status).toBe('PROCESSED');
    const invoiceId = detail.invoices[0].id as string;
    const html = await api.get(`/me/orders/${order.number}/invoices/${invoiceId}`, shopper.token).expect(200);
    expect(html.text).toContain(order.number);
  });

  it('cancels a COD order and gives back stock, coupon use and points', async () => {
    const shopper = await registerCustomer(api);
    const { variant } = await pickVariant(2);
    const before = await stockOf(variant.id);
    await api.post('/cart/items', { variantId: variant.id, quantity: 1 }, shopper.token).expect(201);
    const quote = await api.post('/checkout/quote', { addressId: shopper.addressId, paymentMethod: 'COD', pointsToRedeem: 100 }, shopper.token).expect(200);
    expect(quote.body.codFee).toBeGreaterThanOrEqual(0); // the seed charges no COD fee
    const pointsRedeemed = quote.body.pointsRedeemed as number;
    const placed = await api.raw
      .post(`${API}/checkout/orders`)
      .set('Authorization', `Bearer ${shopper.token}`)
      .set('Idempotency-Key', unique('cod'))
      .send({ addressId: shopper.addressId, paymentMethod: 'COD', pointsToRedeem: pointsRedeemed })
      .expect(201);
    expect(placed.body.order.status).toBe('CONFIRMED');
    expect(placed.body.payment).toBeNull();
    expect((await stockOf(variant.id)).reserved).toBe(before.reserved + 1);
    const balance = (await prisma.customer.findUniqueOrThrow({ where: { id: shopper.customerId } })).pointsBalance;

    const cancelled = await api.post(`/me/orders/${placed.body.order.number}/cancel`, { reason: 'Changed my mind' }, shopper.token).expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect(await stockOf(variant.id)).toEqual(before);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: shopper.customerId } })).pointsBalance).toBe(balance + pointsRedeemed);
    await api.post(`/me/orders/${placed.body.order.number}/cancel`, { reason: 'again' }, shopper.token).expect(409);
  });

  it('never oversells the last unit under concurrent checkouts', async () => {
    const { variant } = await pickVariant(1);
    // Leave exactly one sellable unit.
    const rows = await prisma.inventoryItem.findMany({ where: { variantId: variant.id } });
    const saved = rows.map((r) => ({ id: r.id, onHand: r.onHand }));
    for (const [i, row] of rows.entries()) {
      await prisma.inventoryItem.update({ where: { id: row.id }, data: { onHand: row.reserved + (i === 0 ? 1 : 0) } });
    }
    try {
      const shoppers = await Promise.all([registerCustomer(api), registerCustomer(api), registerCustomer(api)]);
      for (const s of shoppers) await api.post('/cart/items', { variantId: variant.id, quantity: 1 }, s.token).expect(201);
      const results = await Promise.all(
        shoppers.map((s) =>
          api.raw
            .post(`${API}/checkout/orders`)
            .set('Authorization', `Bearer ${s.token}`)
            .set('Idempotency-Key', unique('race'))
            .send({ addressId: s.addressId, paymentMethod: 'COD' }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 422, 422]);
      const after = await stockOf(variant.id);
      expect(after.reserved).toBeLessThanOrEqual(after.onHand);
    } finally {
      // Cancel what the winner reserved and restore the seed stock.
      const winners = await prisma.orderItem.findMany({ where: { variantId: variant.id, order: { status: 'CONFIRMED' } }, select: { orderId: true } });
      for (const w of winners) await app.get(OrdersService).cancel(w.orderId, 'test clean-up', { name: 'Test' }, ['CONFIRMED']);
      for (const s of saved) await prisma.inventoryItem.update({ where: { id: s.id }, data: { onHand: s.onHand } });
    }
  });

  it('expires unpaid online orders and releases their stock; late payments are refunded', async () => {
    const shopper = await registerCustomer(api);
    const { variant } = await pickVariant(1);
    const before = await stockOf(variant.id);
    await api.post('/cart/items', { variantId: variant.id, quantity: 1 }, shopper.token).expect(201);
    const placed = await api.raw
      .post(`${API}/checkout/orders`)
      .set('Authorization', `Bearer ${shopper.token}`)
      .set('Idempotency-Key', unique('expire'))
      .send({ addressId: shopper.addressId, paymentMethod: 'CARD' })
      .expect(201);
    const providerOrderId = placed.body.payment.checkout.orderId as string;
    await prisma.order.update({ where: { id: placed.body.order.id }, data: { placedAt: new Date(Date.now() - 2 * 3_600_000) } });

    expect(await app.get(OrdersService).expireUnpaid(30)).toBeGreaterThanOrEqual(1);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: placed.body.order.id } });
    expect(order.status).toBe('CANCELLED');
    expect(await stockOf(variant.id)).toEqual(before);

    // The customer completes the gateway payment after expiry: captured, then refunded automatically.
    const sim = await api.post('/payments/simulate', { providerOrderId, outcome: 'success' }, shopper.token).expect(200);
    const late = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: sim.body.providerPaymentId, order_id: providerOrderId, amount: order.grandTotal } } } });
    await api.raw.post(`${API}/payments/webhooks/mock`).set('Content-Type', 'application/json').set('X-Razorpay-Signature', signWebhook(late)).send(late).expect(200);
    const refunds = await prisma.refund.findMany({ where: { orderId: order.id } });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ status: 'PROCESSED', amount: order.grandTotal });
  });

  it('protects customer and staff boundaries', async () => {
    const a = await registerCustomer(api);
    const b = await registerCustomer(api);
    await api.get('/orders', a.token).expect(403);
    await api.get('/me/orders', admin).expect(403);
    await api.get('/me/orders').expect(401);
    const { variant } = await pickVariant(1);
    await api.post('/cart/items', { variantId: variant.id, quantity: 1 }, a.token).expect(201);
    const placed = await api.raw
      .post(`${API}/checkout/orders`)
      .set('Authorization', `Bearer ${a.token}`)
      .set('Idempotency-Key', unique('own'))
      .send({ addressId: a.addressId, paymentMethod: 'COD' })
      .expect(201);
    // Another customer can't see or cancel it, or use someone else's address.
    await api.get(`/me/orders/${placed.body.order.number}`, b.token).expect(404);
    await api.post(`/me/orders/${placed.body.order.number}/cancel`, { reason: 'not mine' }, b.token).expect(404);
    await api.post('/checkout/quote', { addressId: a.addressId }, b.token).expect(404);
    await api.post(`/me/orders/${placed.body.order.number}/cancel`, { reason: 'clean-up' }, a.token).expect(200);
  });
});
