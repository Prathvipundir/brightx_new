import { createHash } from 'node:crypto';
import { IntegrationError, str, type IntegrationAdapter } from '../adapter.js';
import { googleAccessToken } from '../google-auth.js';

export interface PurchaseEvent {
  orderNumber: string;
  customerId: string;
  email: string;
  phone?: string | null;
  /** Paise. */
  value: number;
  tax: number;
  shipping: number;
  coupon?: string | null;
  items: { id: string; name: string; brand: string; price: number; quantity: number }[];
  occurredAt: string;
  refund?: boolean;
}

const rupees = (paise: number) => Math.round(paise) / 100;
const sha256 = (value: string) => createHash('sha256').update(value.trim().toLowerCase()).digest('hex');

/** GA4 client_id derived from our customer id (stable, not personal data). Pure. */
export function ga4ClientId(customerId: string): string {
  const digest = createHash('sha256').update(customerId).digest();
  return `${digest.readUInt32BE(0)}.${digest.readUInt32BE(4)}`;
}

/** GA4 Measurement Protocol body for a purchase / refund. Pure. */
export function ga4Payload(event: PurchaseEvent) {
  return {
    client_id: ga4ClientId(event.customerId),
    user_id: event.customerId,
    timestamp_micros: new Date(event.occurredAt).getTime() * 1000,
    events: [
      {
        name: event.refund ? 'refund' : 'purchase',
        params: {
          transaction_id: event.orderNumber,
          currency: 'INR',
          value: rupees(event.value),
          tax: rupees(event.tax),
          shipping: rupees(event.shipping),
          ...(event.coupon ? { coupon: event.coupon } : {}),
          items: event.items.map((i) => ({ item_id: i.id, item_name: i.name, item_brand: i.brand, price: rupees(i.price), quantity: i.quantity })),
        },
      },
    ],
  };
}

/**
 * Google Analytics 4: the storefront loads gtag with the measurement id; the
 * API sends purchases and refunds server-side with the Measurement Protocol,
 * so they are recorded even when the browser blocks scripts.
 */
export const ga4Adapter: IntegrationAdapter = {
  key: 'ga4',
  name: 'Google Analytics 4',
  category: 'ANALYTICS',
  description: 'Page views and e-commerce events in the browser, plus server-side purchase and refund events.',
  docsUrl: 'https://developers.google.com/analytics/devguides/collection/protocol/ga4',
  sandbox: { supported: true, notes: 'Test connection validates events against GA4’s debug endpoint, which records nothing. Use DebugView for live checks.' },
  fields: [
    { key: 'measurementId', label: 'Measurement ID', type: 'text', required: true, placeholder: 'G-XXXXXXXXXX', public: true },
    { key: 'apiSecret', label: 'Measurement Protocol API secret', type: 'text', secret: true, required: true, help: 'Admin → Data streams → (stream) → Measurement Protocol API secrets.' },
  ],
  operations: [{ key: 'event.send', label: 'Send purchase/refund', description: 'Server-side purchase or refund event (sent when orders are confirmed or refunded).', manual: false }],
  async testConnection(ctx) {
    const id = ctx.require('measurementId');
    if (!/^G-[A-Z0-9]{4,}$/i.test(id)) return { ok: false, message: 'Measurement ID should look like G-XXXXXXXXXX' };
    const res = await ctx.http<{ validationMessages?: { description: string }[] }>({
      method: 'POST',
      url: `https://www.google-analytics.com/debug/mp/collect?measurement_id=${encodeURIComponent(id)}&api_secret=${encodeURIComponent(ctx.require('apiSecret'))}`,
      body: ga4Payload({ orderNumber: 'TEST-1', customerId: 'test', email: '', value: 100_00, tax: 18_00, shipping: 0, items: [{ id: 'SKU', name: 'Test', brand: 'Test', price: 100_00, quantity: 1 }], occurredAt: new Date().toISOString() }),
    });
    const messages = res.data.validationMessages ?? [];
    return messages.length
      ? { ok: false, message: `GA4 rejected the test event: ${messages.map((m) => m.description).join('; ')}` }
      : { ok: true, message: 'GA4 accepted a test purchase event (debug endpoint). The API secret itself is only checked by live collection.' };
  },
  async run(ctx, operation, input) {
    if (operation !== 'event.send') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const event = input['event'] as PurchaseEvent;
    await ctx.http({
      method: 'POST',
      url: `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(ctx.require('measurementId'))}&api_secret=${encodeURIComponent(ctx.require('apiSecret'))}`,
      body: ga4Payload(event),
    });
    return { itemsTotal: 1, itemsSucceeded: 1, message: `${event.refund ? 'Refund' : 'Purchase'} ${event.orderNumber} sent to GA4` };
  },
};

const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters';

/** Google Search Console: ownership meta tag on the storefront and sitemap submission via the API. */
export const searchConsoleAdapter: IntegrationAdapter = {
  key: 'search-console',
  name: 'Google Search Console',
  category: 'SEO',
  description: 'Verifies the site with a meta tag and submits the sitemap through the Search Console API.',
  docsUrl: 'https://developers.google.com/webmaster-tools/v1/api_reference_index',
  sandbox: { supported: false, notes: 'Search Console has no sandbox; use a staging property if you need to test.' },
  fields: [
    { key: 'verificationToken', label: 'HTML tag verification token', type: 'text', public: true, help: 'The content="…" value of the google-site-verification meta tag.' },
    { key: 'siteUrl', label: 'Property', type: 'text', required: true, placeholder: 'sc-domain:example.com or https://www.example.com/' },
    { key: 'serviceAccount', label: 'Service account key (JSON)', type: 'textarea', secret: true, required: true, help: 'Add the service account email as an Owner of the property.' },
  ],
  operations: [{ key: 'sitemap.submit', label: 'Submit sitemap', description: 'Submits /sitemap.xml to Search Console.', manual: true, everyMinutes: 1440 }],
  async testConnection(ctx) {
    const token = await googleAccessToken(ctx, ctx.require('serviceAccount'), GSC_SCOPE);
    const site = ctx.require('siteUrl');
    const res = await ctx.http<{ permissionLevel?: string }>({
      url: `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}`,
      headers: { Authorization: `Bearer ${token}` },
    });
    return { ok: true, message: `Access to ${site}: ${res.data.permissionLevel ?? 'granted'}` };
  },
  async run(ctx, operation, input) {
    if (operation !== 'sitemap.submit') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const token = await googleAccessToken(ctx, ctx.require('serviceAccount'), GSC_SCOPE);
    const sitemapUrl = str(input['sitemapUrl']);
    await ctx.http({
      method: 'PUT',
      url: `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(ctx.require('siteUrl'))}/sitemaps/${encodeURIComponent(sitemapUrl)}`,
      headers: { Authorization: `Bearer ${token}` },
    });
    return { itemsTotal: 1, itemsSucceeded: 1, message: `Submitted ${sitemapUrl}` };
  },
};

const MERCHANT_SCOPE = 'https://www.googleapis.com/auth/content';

/**
 * Google Merchant Center: a scheduled-fetch product feed (RSS 2.0 with g:
 * attributes) served by this API; the optional service account lets us check
 * the account through the Merchant API.
 */
export const merchantCenterAdapter: IntegrationAdapter = {
  key: 'merchant-center',
  name: 'Google Merchant Center',
  category: 'MARKETING',
  description: 'Product feed for Google Shopping and free listings, with validation of required attributes.',
  docsUrl: 'https://support.google.com/merchants/answer/7052112',
  sandbox: { supported: false, notes: 'Merchant Center has no sandbox. Validate the feed here, then add it as a scheduled fetch in a test data source.' },
  webhookPath: '/integrations/merchant-center/feed.xml',
  fields: [
    { key: 'merchantId', label: 'Merchant Center ID', type: 'text', required: true },
    { key: 'feedToken', label: 'Feed access token', type: 'text', secret: true, required: true, help: 'Appended as ?token=… to the feed URL so only Google can fetch it.' },
    { key: 'googleCategory', label: 'Default Google product category', type: 'text', placeholder: 'Apparel & Accessories' },
    { key: 'serviceAccount', label: 'Service account key (JSON, optional)', type: 'textarea', secret: true, help: 'Lets Test connection check the account through the Merchant API.' },
  ],
  operations: [{ key: 'feed.validate', label: 'Validate feed', description: 'Builds the feed and lists products missing required attributes.', manual: true, everyMinutes: 1440 }],
  async testConnection(ctx) {
    const merchantId = ctx.require('merchantId');
    if (!/^\d{5,15}$/.test(merchantId)) return { ok: false, message: 'Merchant Center ID should be numeric' };
    if (!str(ctx.credentials['feedToken'])) return { ok: false, message: 'Set a feed access token' };
    if (!str(ctx.credentials['serviceAccount'])) {
      return { ok: true, message: 'Feed is configured. Add a service account to verify the account through the Merchant API.' };
    }
    const token = await googleAccessToken(ctx, ctx.require('serviceAccount'), MERCHANT_SCOPE);
    const res = await ctx.http<{ accountName?: string }>({
      url: `https://merchantapi.googleapis.com/accounts/v1/accounts/${merchantId}`,
      headers: { Authorization: `Bearer ${token}` },
    });
    return { ok: true, message: `Merchant API access to ${res.data.accountName ?? merchantId}` };
  },
  async run(ctx, operation, input) {
    if (operation !== 'feed.validate') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const issues = (input['issues'] as { id: string; problems: string[] }[]) ?? [];
    const total = Number(input['total'] ?? 0);
    for (const issue of issues.slice(0, 50)) await ctx.log('WARN', `${issue.id}: ${issue.problems.join(', ')}`);
    return { itemsTotal: total, itemsSucceeded: total - issues.length, itemsFailed: issues.length, message: `${total - issues.length}/${total} products are feed-ready` };
  },
};

/** Meta Pixel (browser) + Conversions API (server) with event deduplication by order number. */
export const metaAdapter: IntegrationAdapter = {
  key: 'meta-pixel',
  name: 'Meta Pixel & Conversions API',
  category: 'ANALYTICS',
  description: 'Browser pixel for ads measurement plus server-side Purchase events, deduplicated by order number.',
  docsUrl: 'https://developers.facebook.com/docs/marketing-api/conversions-api',
  sandbox: { supported: true, notes: 'In Sandbox mode events carry your Test Event Code and appear only in Events Manager → Test events.' },
  fields: [
    { key: 'pixelId', label: 'Pixel ID', type: 'text', required: true, public: true },
    { key: 'accessToken', label: 'Conversions API access token', type: 'text', secret: true, required: true },
    { key: 'testEventCode', label: 'Test event code', type: 'text', help: 'Used in Sandbox mode (Events Manager → Test events).' },
    { key: 'graphVersion', label: 'Graph API version', type: 'text', placeholder: 'v23.0' },
  ],
  operations: [{ key: 'event.send', label: 'Send Purchase', description: 'Server-side Purchase event (sent when orders are confirmed).', manual: false }],
  async testConnection(ctx) {
    const version = str(ctx.config['graphVersion']) || 'v23.0';
    const res = await ctx.http<{ id: string; name?: string }>({
      url: `https://graph.facebook.com/${version}/${encodeURIComponent(ctx.require('pixelId'))}?fields=id,name&access_token=${encodeURIComponent(ctx.require('accessToken'))}`,
    });
    if (ctx.mode === 'SANDBOX' && !str(ctx.config['testEventCode'])) {
      return { ok: false, message: `Pixel "${res.data.name ?? res.data.id}" found, but Sandbox mode needs a test event code` };
    }
    return { ok: true, message: `Connected to pixel "${res.data.name ?? res.data.id}"` };
  },
  async run(ctx, operation, input) {
    if (operation !== 'event.send') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const event = input['event'] as PurchaseEvent;
    if (event.refund) return { itemsTotal: 0, message: 'Refunds are not sent to Meta' };
    const version = str(ctx.config['graphVersion']) || 'v23.0';
    const phone = (event.phone ?? '').replace(/\D/g, '');
    const res = await ctx.http<{ events_received?: number }>({
      method: 'POST',
      url: `https://graph.facebook.com/${version}/${encodeURIComponent(ctx.require('pixelId'))}/events?access_token=${encodeURIComponent(ctx.require('accessToken'))}`,
      body: {
        data: [
          {
            event_name: 'Purchase',
            event_time: Math.floor(new Date(event.occurredAt).getTime() / 1000),
            event_id: event.orderNumber,
            action_source: 'website',
            user_data: {
              em: [sha256(event.email)],
              ...(phone ? { ph: [sha256(phone.length === 10 ? `91${phone}` : phone)] } : {}),
              external_id: [sha256(event.customerId)],
            },
            custom_data: {
              currency: 'INR',
              value: rupees(event.value),
              order_id: event.orderNumber,
              content_type: 'product',
              contents: event.items.map((i) => ({ id: i.id, quantity: i.quantity, item_price: rupees(i.price) })),
            },
          },
        ],
        ...(ctx.mode === 'SANDBOX' && str(ctx.config['testEventCode']) ? { test_event_code: str(ctx.config['testEventCode']) } : {}),
      },
    });
    return { itemsTotal: 1, itemsSucceeded: res.data.events_received ?? 1, message: `Purchase ${event.orderNumber} sent to Meta` };
  },
};
