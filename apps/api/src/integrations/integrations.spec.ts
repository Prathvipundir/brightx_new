import { createECDH, createDecipheriv, createVerify, hkdfSync, createPublicKey, randomBytes } from 'node:crypto';
import { ga4ClientId, ga4Payload } from './adapters/analytics.adapters.js';
import { mapStockRows, pick } from './adapters/marg.adapter.js';
import { toE164India } from './adapters/messaging.adapters.js';
import { mapShiprocketStatus } from './adapters/shiprocket.adapter.js';
import { parseImportResponse, voucherXml } from './adapters/tally.adapter.js';
import { IntegrationError } from './adapter.js';
import { isRetryableStatus } from './http.js';
import { safeEqual } from './integrations.controller.js';
import { retryDelayMs } from './integrations.service.js';
import { feedIssues, merchantFeedXml, type FeedVariant } from './merchant-feed.js';
import { maskSecret, redact, SecretBox } from './secrets.js';
import { encryptPushPayload, generateVapidKeys, vapidAuthorization } from './webpush.js';

describe('SecretBox', () => {
  const box = new SecretBox('x'.repeat(32));
  it('round-trips credentials and never stores plaintext', () => {
    const sealed = box.encrypt({ keySecret: 'rzp_secret_123' });
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(sealed).not.toContain('rzp_secret_123');
    expect(box.decrypt(sealed)).toEqual({ keySecret: 'rzp_secret_123' });
    expect(box.decrypt(null)).toEqual({});
  });
  it('fails on tampering or a different key', () => {
    const sealed = box.encrypt({ a: 'b' });
    const parts = sealed.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => box.decrypt(parts.join('.'))).toThrow();
    expect(() => new SecretBox('y'.repeat(32)).decrypt(sealed)).toThrow();
    expect(() => new SecretBox('short')).toThrow();
  });
  it('masks and redacts', () => {
    expect(maskSecret('abcdef1234')).toBe('••••1234');
    expect(maskSecret(undefined)).toBeNull();
    expect(redact({ password: 'p', nested: { apiKey: 'k', ok: 1 } })).toEqual({ password: '[redacted]', nested: { apiKey: '[redacted]', ok: 1 } });
  });
});

describe('retry policy', () => {
  it('backs off exponentially with a cap', () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(240_000);
    expect(retryDelayMs(3)).toBe(960_000);
    expect(retryDelayMs(10)).toBe(6 * 3_600_000);
  });
  it('treats timeouts, rate limits and server errors as retryable', () => {
    expect([408, 425, 429, 500, 503].every(isRetryableStatus)).toBe(true);
    expect([400, 401, 403, 404, 422].some(isRetryableStatus)).toBe(false);
  });
  it('compares secrets in constant time', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual(undefined, 'a')).toBe(false);
  });
});

describe('web push', () => {
  it('signs a verifiable VAPID JWT', () => {
    const keys = generateVapidKeys();
    const header = vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 'mailto:care@example.com', 1_000_000);
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(k).toBe(keys.publicKey);
    const [h, c, s] = token!.split('.');
    expect(JSON.parse(Buffer.from(c!, 'base64url').toString())).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'mailto:care@example.com' });
    const raw = Buffer.from(keys.publicKey, 'base64url');
    const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' });
    expect(createVerify('SHA256').update(`${h}.${c}`).verify({ key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(s!, 'base64url'))).toBe(true);
  });

  it('encrypts payloads the browser can decrypt (RFC 8291)', () => {
    const browser = createECDH('prime256v1');
    browser.generateKeys();
    const auth = randomBytes(16);
    const body = encryptPushPayload('{"title":"Hi"}', { p256dh: browser.getPublicKey().toString('base64url'), auth: auth.toString('base64url') });
    // Receiver side.
    const salt = body.subarray(0, 16);
    const idLen = body.readUInt8(20);
    const serverPublic = body.subarray(21, 21 + idLen);
    const ciphertext = body.subarray(21 + idLen);
    const shared = browser.computeSecret(serverPublic);
    const ikm = Buffer.from(hkdfSync('sha256', shared, auth, Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), serverPublic]), 32));
    const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
    const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
    const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
    decipher.setAuthTag(ciphertext.subarray(-16));
    const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]);
    expect(plain.subarray(0, -1).toString()).toBe('{"title":"Hi"}');
    expect(plain.at(-1)).toBe(2);
  });
});

describe('adapters (pure parts)', () => {
  it('builds a balanced Tally sales voucher', () => {
    const xml = voucherXml(
      { type: 'Sales', number: 'INV/1', date: new Date('2026-04-02T00:00:00Z'), narration: 'A & B', partyLedger: 'Online Customers', taxable: 100_000, cgst: 6_000, sgst: 6_000, igst: 0, charges: 9_900, total: 121_901 },
      { sales: 'Sales', cgst: 'CGST', sgst: 'SGST', igst: 'IGST', charges: 'Shipping', roundOff: 'Round Off' },
      'NOVA',
    );
    expect(xml).toContain('<DATE>20260402</DATE>');
    expect(xml).toContain('A &amp; B');
    expect(xml).toContain('<AMOUNT>-1219.01</AMOUNT>');
    expect(xml).toContain('<LEDGERNAME>Round Off</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>0.01</AMOUNT>');
    expect(xml).not.toContain('<LEDGERNAME>IGST</LEDGERNAME>');
    const amounts = [...xml.matchAll(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].map((m) => Number(m[1]));
    expect(Math.round(amounts.reduce((a, b) => a + b, 0) * 100)).toBe(0);
  });
  it('parses Tally import responses', () => {
    expect(parseImportResponse('<RESPONSE><CREATED>1</CREATED><ERRORS>0</ERRORS><LINEERROR> Ledger missing </LINEERROR></RESPONSE>')).toMatchObject({ created: 1, errors: 0, lineErrors: ['Ledger missing'] });
  });
  it('maps ERP stock rows by configured paths', () => {
    const body = { Details: { Products: [{ code: 'SKU1', stock: '5' }, { code: '', stock: 1 }, { code: 'SKU2', stock: 'x' }] } };
    expect(mapStockRows(body, { listPath: 'Details.Products', skuField: 'code', quantityField: 'stock' })).toEqual([{ sku: 'SKU1', quantity: 5 }]);
    expect(pick({ a: [{ b: 1 }] }, 'a.0.b')).toBe(1);
    expect(() => mapStockRows({}, { listPath: 'x', skuField: 'a', quantityField: 'b' })).toThrow(IntegrationError);
  });
  it('maps Shiprocket statuses', () => {
    expect(mapShiprocketStatus('DELIVERED')).toBe('DELIVERED');
    expect(mapShiprocketStatus('RTO INITIATED')).toBe('RTO');
    expect(mapShiprocketStatus('Out For Delivery')).toBe('OUT_FOR_DELIVERY');
    expect(mapShiprocketStatus('PICKED UP')).toBe('PICKED_UP');
    expect(mapShiprocketStatus('IN TRANSIT')).toBe('IN_TRANSIT');
    expect(mapShiprocketStatus('UNDELIVERED')).toBe('EXCEPTION');
    expect(mapShiprocketStatus('AWB ASSIGNED')).toBeNull();
  });
  it('normalises Indian mobile numbers', () => {
    expect(toE164India('98765 43210')).toBe('919876543210');
    expect(toE164India('+91-98765-43210')).toBe('919876543210');
    expect(toE164India('09876543210')).toBe('919876543210');
    expect(() => toE164India('12345')).toThrow(IntegrationError);
  });
  it('builds GA4 purchase and refund payloads in rupees with a stable client id', () => {
    const event = { orderNumber: 'NV-1', customerId: 'cust-1', email: 'a@b.c', value: 129_900, tax: 13_918, shipping: 0, coupon: 'SAVE', items: [{ id: 'S1', name: 'Tee', brand: 'NOVA', price: 129_900, quantity: 1 }], occurredAt: '2026-06-01T00:00:00Z' };
    const p = ga4Payload(event);
    expect(p.client_id).toBe(ga4ClientId('cust-1'));
    expect(p.events[0]).toMatchObject({ name: 'purchase', params: { transaction_id: 'NV-1', value: 1299, currency: 'INR', coupon: 'SAVE' } });
    expect(ga4Payload({ ...event, refund: true }).events[0]!.name).toBe('refund');
  });
});

describe('Merchant Center feed', () => {
  const item: FeedVariant = { sku: 'S1', productSku: 'P1', title: 'NOVA Tee - Black - M', description: 'Soft tee', link: 'https://x.in/products/tee', images: ['https://x.in/1.jpg', 'https://x.in/2.jpg'], price: 79_900, listPrice: 99_900, available: true, brand: 'NOVA', colour: 'Black', size: 'M', category: '' };
  it('lists missing required attributes', () => {
    expect(feedIssues(item)).toEqual([]);
    expect(feedIssues({ ...item, images: [], brand: ' ' })).toEqual(['missing image', 'missing brand']);
  });
  it('emits sale prices and skips invalid items', () => {
    const xml = merchantFeedXml({ title: 'NOVA', link: 'https://x.in', items: [item, { ...item, sku: 'BAD', images: [] }] });
    expect(xml).toContain('<g:price>999.00 INR</g:price><g:sale_price>799.00 INR</g:sale_price>');
    expect(xml).toContain('<g:additional_image_link>https://x.in/2.jpg</g:additional_image_link>');
    expect(xml).not.toContain('BAD');
  });
});
