import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import {
  type CreateGatewayOrderInput,
  type GatewayOrder,
  type GatewayRefund,
  hmacHex,
  type ParsedWebhook,
  PaymentGatewayError,
  type PaymentProvider,
  safeEqualHex,
} from './payment-provider.js';

interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  baseUrl?: string;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
}

type Entity = Record<string, unknown>;

/**
 * Razorpay Orders API integration (works with rzp_test_ sandbox keys).
 *
 * Flow: createOrder → storefront opens Razorpay Checkout with `checkout` →
 * checkout returns razorpay_payment_id + razorpay_signature → we verify
 * HMAC_SHA256(order_id|payment_id, key_secret) → capture is confirmed. Webhooks
 * (payment.captured / payment.failed / refund.processed) are verified with
 * HMAC_SHA256(raw body, webhook_secret) and make the flow robust if the
 * browser closes before returning.
 * Assumes automatic capture is enabled on the Razorpay account (the default).
 */
export class RazorpayProvider implements PaymentProvider {
  readonly name = 'razorpay';
  get publicKeyId(): string {
    return this.config.keyId;
  }
  private readonly logger = new Logger(RazorpayProvider.name);
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: RazorpayConfig) {
    this.baseUrl = config.baseUrl ?? 'https://api.razorpay.com/v1';
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrder> {
    const order = await this.request<{ id: string; amount: number; currency: string }>('POST', '/orders', {
      amount: input.amount,
      currency: input.currency,
      receipt: input.receipt.slice(0, 40),
      notes: input.notes ?? {},
    });
    return {
      providerOrderId: order.id,
      checkout: {
        provider: this.name,
        keyId: this.config.keyId,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
      },
    };
  }

  verifyPaymentSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean {
    const expected = hmacHex(this.config.keySecret, `${input.providerOrderId}|${input.providerPaymentId}`);
    return safeEqualHex(expected, input.signature);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    return safeEqualHex(hmacHex(this.config.webhookSecret, rawBody), signature);
  }

  parseWebhook(body: unknown, eventIdHeader?: string): ParsedWebhook {
    const event = (body ?? {}) as { event?: string; payload?: Record<string, { entity?: Entity }> };
    const type = event.event ?? 'unknown';
    const eventId = eventIdHeader ?? createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const payment = event.payload?.['payment']?.entity;
    const refund = event.payload?.['refund']?.entity;
    const str = (entity: Entity | undefined, key: string) => (typeof entity?.[key] === 'string' ? (entity[key]) : '');
    const num = (entity: Entity | undefined, key: string) => (typeof entity?.[key] === 'number' ? (entity[key]) : 0);

    switch (type) {
      case 'payment.captured':
      case 'order.paid':
        return {
          eventId,
          type,
          outcome: payment
            ? { kind: 'captured', providerOrderId: str(payment, 'order_id'), providerPaymentId: str(payment, 'id'), amount: num(payment, 'amount'), fee: num(payment, 'fee') }
            : { kind: 'ignored' },
        };
      case 'payment.failed':
        return {
          eventId,
          type,
          outcome: {
            kind: 'failed',
            providerOrderId: str(payment, 'order_id'),
            providerPaymentId: str(payment, 'id') || undefined,
            reason: str(payment, 'error_description') || 'Payment failed',
          },
        };
      case 'refund.processed':
        return {
          eventId,
          type,
          outcome: { kind: 'refund-processed', providerPaymentId: str(refund, 'payment_id'), providerRefundId: str(refund, 'id'), amount: num(refund, 'amount') },
        };
      case 'refund.failed':
        return {
          eventId,
          type,
          outcome: { kind: 'refund-failed', providerPaymentId: str(refund, 'payment_id'), providerRefundId: str(refund, 'id'), reason: 'Refund failed at the gateway' },
        };
      default:
        return { eventId, type, outcome: { kind: 'ignored' } };
    }
  }

  async refund(input: { providerPaymentId: string; amount: number; notes?: Record<string, string> }): Promise<GatewayRefund> {
    const refund = await this.request<{ id: string; status: string }>('POST', `/payments/${encodeURIComponent(input.providerPaymentId)}/refund`, {
      amount: input.amount,
      notes: input.notes ?? {},
    });
    return { reference: refund.id, status: refund.status === 'processed' ? 'processed' : 'pending' };
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const auth = Buffer.from(`${this.config.keyId}:${this.config.keySecret}`).toString('base64');
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new PaymentGatewayError(`Payment gateway unreachable: ${(error as Error).message}`, true);
    }
    const payload = (await response.json().catch(() => ({}))) as { error?: { description?: string } } & T;
    if (!response.ok) {
      const description = payload.error?.description ?? `HTTP ${response.status}`;
      this.logger.warn({ path, status: response.status, description }, 'Razorpay request failed');
      throw new PaymentGatewayError(description, response.status >= 500 || response.status === 429);
    }
    return payload;
  }
}
