import { createHmac, timingSafeEqual } from 'node:crypto';

export interface CreateGatewayOrderInput {
  /** Paise. */
  amount: number;
  currency: string;
  /** Our reference (order number + attempt). */
  receipt: string;
  notes?: Record<string, string>;
}

export interface GatewayOrder {
  providerOrderId: string;
  /** Data the storefront needs to open the gateway's checkout. Never contains secrets. */
  checkout: Record<string, unknown>;
}

export type WebhookOutcome =
  | { kind: 'captured'; providerOrderId: string; providerPaymentId: string; amount: number; fee?: number }
  | { kind: 'failed'; providerOrderId: string; providerPaymentId?: string; reason: string }
  | { kind: 'refund-processed'; providerPaymentId: string; providerRefundId: string; amount: number }
  | { kind: 'refund-failed'; providerPaymentId: string; providerRefundId: string; reason: string }
  | { kind: 'ignored' };

export interface ParsedWebhook {
  eventId: string;
  type: string;
  outcome: WebhookOutcome;
}

export interface GatewayRefund {
  reference: string;
  /** Some gateways settle refunds asynchronously (confirmed later by webhook). */
  status: 'processed' | 'pending';
}

/**
 * Payment gateway contract. Implementations: Razorpay (live/sandbox) and Mock (local dev).
 * The rest of the system only talks to this interface.
 */
export interface PaymentProvider {
  readonly name: string;
  /** Public key the browser checkout needs (never the secret). */
  readonly publicKeyId?: string;
  createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrder>;
  /** Verifies the signature the checkout returns after a successful payment. */
  verifyPaymentSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean;
  /** Verifies a webhook against the exact raw request body. */
  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean;
  parseWebhook(body: unknown, eventIdHeader?: string): ParsedWebhook;
  refund(input: { providerPaymentId: string; amount: number; notes?: Record<string, string> }): Promise<GatewayRefund>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export function hmacHex(secret: string, payload: string | Buffer): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/** Constant-time comparison of two hex signatures. */
export function safeEqualHex(expected: string, actual: string): boolean {
  if (!/^[0-9a-f]+$/i.test(actual) || expected.length !== actual.length) return false;
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'));
}

export class PaymentGatewayError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}
