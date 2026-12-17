import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { MarketingService } from '../src/marketing/marketing.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { client, createTestApp, registerCustomer, staffToken, unique } from './helpers.js';

/**
 * Phase 6 against a real (test) database: the integration framework (secure
 * credentials, status, test connection, sync history, error logs, retries,
 * webhooks, product feed), marketing (referrals, campaigns, abandoned carts,
 * honest notification outcomes) and SEO (meta, sitemap, redirects).
 * No request leaves the machine: failing connections use a closed local port.
 */
describe('Growth, SEO and integrations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let api: ReturnType<typeof client>;
  let admin: string;
  const closedPort = 'http://127.0.0.1:9';

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    api = client(app);
    admin = await staffToken(api);
  });

  afterAll(async () => {
    // Leave integrations as the seed has them so other suites use the mock gateway.
    await prisma.integration.updateMany({ data: { enabled: false, credentials: null, config: {}, status: 'NOT_CONFIGURED' } });
    await app.close();
  });

  it('stores credentials encrypted, masks them and guards the admin API', async () => {
    const shopper = await registerCustomer(api);
    await api.get('/integrations', shopper.token).expect(403);
    await api.get('/integrations').expect(401);

    const list = await api.get('/integrations', admin).expect(200);
    const keys = (list.body as { key: string }[]).map((i) => i.key);
    expect(keys).toEqual(expect.arrayContaining(['razorpay', 'shiprocket', 'marg', 'tally', 'ga4', 'search-console', 'merchant-center', 'meta-pixel', 'whatsapp', 'sms', 'email', 'push']));

    const saved = await api
      .patch('/integrations/razorpay', { mode: 'SANDBOX', config: { keyId: 'rzp_test_e2eKey' }, secrets: { keySecret: 'e2e-super-secret-value', webhookSecret: 'whsec-e2e' } }, admin)
      .expect(200);
    expect(saved.body.secrets).toEqual({ keySecret: '••••alue', webhookSecret: '••••-e2e' });
    expect(JSON.stringify(saved.body)).not.toContain('e2e-super-secret-value');
    const row = await prisma.integration.findUniqueOrThrow({ where: { key: 'razorpay' } });
    expect(row.credentials).toMatch(/^v1\./);
    expect(row.credentials).not.toContain('e2e-super-secret-value');

    await api.patch('/integrations/razorpay', { config: { nope: 1 } }, admin).expect(400);
    await api.patch('/integrations/shiprocket', { enabled: true }, admin).expect(422);
    await api.patch('/integrations/razorpay', { secrets: { keySecret: null } }, admin).expect(200);
    expect((await api.get('/integrations/razorpay', admin).expect(200)).body.secrets.keySecret).toBeNull();
  });

  it('records failed connection tests and operations, logs errors and schedules retries', async () => {
    await api.patch('/integrations/tally', { config: { serverUrl: closedPort, company: 'NOVA' } }, admin).expect(200);
    const test = await api.post('/integrations/tally/test', {}, admin).expect(200);
    expect(test.body.ok).toBe(false);
    const tally = await api.get('/integrations/tally', admin).expect(200);
    expect(tally.body.status).toBe('ERROR');
    expect(tally.body.lastError).toBeTruthy();
    expect(tally.body.recentRuns[0]).toMatchObject({ operation: 'connection.test', status: 'FAILED', trigger: 'TEST' });

    // Manual retry of the failed test re-runs it (and fails again, honestly).
    const retried = await api.post(`/integrations/runs/${test.body.runId}/retry`, {}, admin).expect(200);
    expect(retried.body.ok).toBe(false);

    // A network failure in an operation is retryable with backoff.
    await api
      .patch('/integrations/marg', { enabled: true, config: { baseUrl: closedPort, stockPath: '/stock', skuField: 'code', quantityField: 'stock', warehouseCode: 'BOM-01' }, secrets: { apiKey: 'k' } }, admin)
      .expect(200);
    await api.post('/integrations/marg/operations/stock.pull', {}, admin).expect(422);
    await api.post('/integrations/marg/operations/orders.push', {}, admin).expect(404); // not a manual operation
    const runs = await api.get('/integrations/runs?key=marg&status=FAILED', admin).expect(200);
    const failed = runs.body.data[0];
    expect(failed).toMatchObject({ operation: 'stock.pull', status: 'FAILED', retryable: true, attempt: 1 });
    expect(new Date(failed.nextRetryAt).getTime()).toBeGreaterThan(Date.now());

    const detail = await api.get(`/integrations/runs/${failed.id}`, admin).expect(200);
    expect(detail.body.logs.some((l: { level: string }) => l.level === 'ERROR')).toBe(true);
    const logs = await api.get('/integrations/logs?key=marg&level=ERROR', admin).expect(200);
    expect(logs.body.meta.totalItems).toBeGreaterThan(0);

    // The retry job picks up due runs and records the next attempt.
    await prisma.integrationRun.update({ where: { id: failed.id }, data: { nextRetryAt: new Date(Date.now() - 1000) } });
    const { IntegrationsService } = await import('../src/integrations/integrations.service.js');
    await app.get(IntegrationsService).retryDue();
    const next = await prisma.integrationRun.findFirstOrThrow({ where: { retryOfId: failed.id } });
    expect(next).toMatchObject({ attempt: 2, trigger: 'RETRY', status: 'FAILED' });
    await api.patch('/integrations/marg', { enabled: false }, admin).expect(200);
  });

  it('verifies webhooks and protects the product feed', async () => {
    // Shiprocket: token required.
    await api.post('/integrations/shiprocket/webhook', { awb: 'X' }).expect(401);
    await api
      .patch('/integrations/shiprocket', { enabled: true, config: { email: 'ops@example.com', pickupLocation: 'Primary' }, secrets: { password: 'p', webhookToken: 'sr-hook-token' } }, admin)
      .expect(200);
    await api.raw.post('/api/v1/integrations/shiprocket/webhook').set('x-api-key', 'wrong').send({ awb: 'X' }).expect(401);
    await api.raw.post('/api/v1/integrations/shiprocket/webhook').set('x-api-key', 'sr-hook-token').send({ awb: 'UNKNOWN-AWB', current_status: 'DELIVERED' }).expect(200);

    // WhatsApp: verify-token handshake and signed deliveries.
    await api.patch('/integrations/whatsapp', { config: { phoneNumberId: '123' }, secrets: { accessToken: 't', appSecret: 'wa-app-secret', verifyToken: 'wa-verify' } }, admin).expect(200);
    await api.get('/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42').expect(403);
    const challenge = await api.get('/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wa-verify&hub.challenge=1158201444').expect(200);
    expect(challenge.text).toBe('1158201444');
    const payload = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.1', status: 'failed', recipient_id: '919876543210', errors: [{ code: 131026, title: 'Undeliverable' }] }] } }] }] });
    const failedLogs = () => prisma.integrationLog.count({ where: { integrationKey: 'whatsapp', message: { contains: 'Undeliverable' } } });
    const logsBefore = await failedLogs();
    await api.raw.post('/api/v1/integrations/whatsapp/webhook').set('Content-Type', 'application/json').set('x-hub-signature-256', 'sha256=00').send(payload).expect(401);
    await api.raw
      .post('/api/v1/integrations/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('x-hub-signature-256', `sha256=${createHmac('sha256', 'wa-app-secret').update(payload).digest('hex')}`)
      .send(payload)
      .expect(200);
    expect(await failedLogs()).toBe(logsBefore + 1);

    // Merchant Center feed: hidden until enabled, then token-protected.
    await api.get('/integrations/merchant-center/feed.xml?token=x').expect(404);
    await api.patch('/integrations/merchant-center', { enabled: true, config: { merchantId: '1' }, secrets: { feedToken: 'feed-token-e2e' } }, admin).expect(200);
    await api.get('/integrations/merchant-center/feed.xml?token=wrong').expect(403);
    const feed = await api.get('/integrations/merchant-center/feed.xml?token=feed-token-e2e').expect(200);
    expect(feed.headers['content-type']).toContain('application/xml');
    expect(feed.text).toContain('<g:id>');
    expect(feed.text).toMatch(/<g:price>\d+\.\d{2} INR<\/g:price>/);

    // Push keys: generated server-side, public key exposed only once enabled.
    const push = await api.post('/integrations/push/generate-keys', {}, admin).expect(200);
    expect(push.body.config.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(push.body.secrets.privateKey).toMatch(/^••••/);
    await api.patch('/integrations/push', { enabled: true, config: { subject: 'mailto:care@example.com' } }, admin).expect(200);
    const pub = await api.get('/integrations/public').expect(200);
    expect(pub.body.push.publicKey).toBe(push.body.config.publicKey);
    expect(JSON.stringify(pub.body)).not.toMatch(/feed-token-e2e|wa-app-secret|sr-hook-token/);
  });

  it('never reports a message as sent without a provider, and records referrals', async () => {
    const referrer = await registerCustomer(api);
    const welcome = await prisma.notification.findFirstOrThrow({ where: { recipientId: referrer.customerId, event: 'auth.welcome' } });
    expect(welcome.status).toBe('SKIPPED');

    const mine = await api.get('/me/referral', referrer.token).expect(200);
    expect(mine.body.code).toMatch(/^[A-Z0-9]{4,16}$/);
    await api.post('/auth/register', { name: 'Bad Ref', email: `${unique('ref')}@example.com`, password: 'Shopper@12345', referralCode: 'NOSUCHCODE1' }).expect(422);
    const friend = await api.post('/auth/register', { name: 'Friend', email: `${unique('ref')}@example.com`, password: 'Shopper@12345', referralCode: mine.body.code }).expect(201);
    const referral = await prisma.referral.findUniqueOrThrow({ where: { refereeId: friend.body.user.customerId } });
    expect(referral).toMatchObject({ referrerId: referrer.customerId, status: 'PENDING' });
    const friendRow = await prisma.customer.findUniqueOrThrow({ where: { id: friend.body.user.customerId } });
    expect(friendRow.pointsBalance).toBeGreaterThan(0);
    const after = await api.get('/me/referral', referrer.token).expect(200);
    expect(after.body.referrals).toHaveLength(1);
  });

  it('refuses campaigns on unconnected channels and reminds abandoned carts with consent', async () => {
    const draft = await api.post('/marketing/campaigns', { name: 'Monsoon sale', channel: 'SMS', body: 'Hi {{name}}, 20% off today.' }, admin).expect(201);
    await api.post(`/marketing/campaigns/${draft.body.id}/schedule`, {}, admin).expect(422);
    const preview = await api.get(`/marketing/campaigns/${draft.body.id}/preview`, admin).expect(200);
    expect(preview.body).toHaveProperty('recipients');

    const shopper = await registerCustomer(api);
    await prisma.customer.update({ where: { id: shopper.customerId }, data: { newsletterOptIn: true } });
    const product = await api.get('/catalog/products?pageSize=5').expect(200);
    const detail = await api.get(`/catalog/products/${product.body.data[0].slug}`).expect(200);
    const variant = (detail.body.variants as { id: string; available: number }[]).find((v) => v.available > 0)!;
    await api.post('/cart/items', { variantId: variant.id, quantity: 1 }, shopper.token).expect(201);
    const cart = await prisma.cart.findFirstOrThrow({ where: { customerId: shopper.customerId } });
    await prisma.cart.update({ where: { id: cart.id }, data: { activityAt: new Date(Date.now() - 3 * 3_600_000) } });

    const marketing = app.get(MarketingService);
    expect(await marketing.remindAbandonedCarts()).toBeGreaterThanOrEqual(1);
    const reminder = await prisma.cartReminder.findFirstOrThrow({ where: { cartId: cart.id } });
    expect(reminder.step).toBe(1);
    const email = await prisma.notification.findFirstOrThrow({ where: { recipientId: shopper.customerId, event: 'cart.abandoned', channel: 'EMAIL' } });
    expect(email.status).toBe('SKIPPED'); // no email provider connected
    // Not reminded twice for the same step.
    await marketing.remindAbandonedCarts();
    expect(await prisma.cartReminder.count({ where: { cartId: cart.id } })).toBe(1);
  });

  it('serves SEO metadata, sitemap, robots and safe redirects', async () => {
    const product = (await api.get('/catalog/products?pageSize=1').expect(200)).body.data[0];
    const meta = await api.get(`/seo/meta?path=/products/${product.slug}`).expect(200);
    expect(meta.body.canonical).toMatch(new RegExp(`/products/${product.slug}$`));
    expect(meta.body.title).toBeTruthy();
    const ld = await api.get(`/seo/structured-data/products/${product.slug}`).expect(200);
    expect(ld.body.product['@type']).toBe('Product');
    expect(ld.body.breadcrumb['@type']).toBe('BreadcrumbList');
    const sitemap = await api.get('/seo/sitemap.xml').expect(200);
    expect(sitemap.text).toContain(`/products/${product.slug}</loc>`);
    expect((await api.get('/seo/robots.txt').expect(200)).text).toContain('Sitemap:');

    const from = `/${unique('old')}`;
    const created = await api.post('/seo/redirects', { fromPath: from, toPath: `/products/${product.slug}`, statusCode: 301 }, admin).expect(201);
    await api.post('/seo/redirects', { fromPath: `/products/${product.slug}`, toPath: from }, admin).expect((res) => expect([400, 409, 422]).toContain(res.status));
    await api.post('/seo/redirects', { fromPath: '/checkout', toPath: '/' }, admin).expect((res) => expect([400, 409, 422]).toContain(res.status));
    const hit = await api.get(`/seo/redirects/match?path=${encodeURIComponent(from + '/')}`).expect(200);
    expect(hit.body).toMatchObject({ toPath: `/products/${product.slug}`, statusCode: 301 });
    await api.delete(`/seo/redirects/${created.body.id}`, admin).expect((res) => expect([200, 204]).toContain(res.status));
  });
});
