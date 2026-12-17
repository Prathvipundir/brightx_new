import { randomBytes } from 'node:crypto';
import {
  type CreateGatewayOrderInput,
  type GatewayOrder,
  type GatewayRefund,
  hmacHex,
  type ParsedWebhook,
  type PaymentProvider,
  safeEqualHex,
} from './payment-provider.js';
import { RazorpayProvider } from './razorpay.provider.js';

/**
 * Local-development gateway. Uses the same signature scheme and webhook format
 * as Razorpay so the whole flow (including signature checks) is exercised
 * without network access. Disabled in production by env validation.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  private readonly webhookParser: RazorpayProvider;

  constructor(
    private readonly keySecret: string,
    private readonly webhookSecret: string,
  ) {
    this.webhookParser = new RazorpayProvider({ keyId: 'mock', keySecret, webhookSecret });
  }

  createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrder> {
    const providerOrderId = `order_mock_${randomBytes(8).toString('hex')}`;
    return Promise.resolve({
      providerOrderId,
      checkout: { provider: this.name, orderId: providerOrderId, amount: input.amount, currency: input.currency },
    });
  }

  /** What a real checkout would return after the customer pays (used by the simulate endpoint and tests). */
  simulatePayment(providerOrderId: string): { providerPaymentId: string; signature: string } {
    const providerPaymentId = `pay_mock_${randomBytes(8).toString('hex')}`;
    return { providerPaymentId, signature: hmacHex(this.keySecret, `${providerOrderId}|${providerPaymentId}`) };
  }

  verifyPaymentSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean {
    return safeEqualHex(hmacHex(this.keySecret, `${input.providerOrderId}|${input.providerPaymentId}`), input.signature);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    return this.webhookParser.verifyWebhookSignature(rawBody, signature);
  }

  parseWebhook(body: unknown, eventIdHeader?: string): ParsedWebhook {
    return this.webhookParser.parseWebhook(body, eventIdHeader);
  }

  refund(_input: { providerPaymentId: string; amount: number }): Promise<GatewayRefund> {
    return Promise.resolve({ reference: `rfnd_mock_${randomBytes(8).toString('hex')}`, status: 'processed' });
  }
}
