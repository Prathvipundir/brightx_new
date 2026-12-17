import { Injectable, Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.validation.js';
import { MockPaymentProvider } from './mock.provider.js';
import {
  type CreateGatewayOrderInput,
  type GatewayOrder,
  type GatewayRefund,
  PAYMENT_PROVIDER,
  type ParsedWebhook,
  type PaymentProvider,
} from './payment-provider.js';
import { RazorpayProvider } from './razorpay.provider.js';

/**
 * The active payment gateway. Starts from the environment (PAYMENT_PROVIDER)
 * and is switched at runtime when the Razorpay integration is enabled in the
 * admin, so keys can be managed without a redeploy.
 */
@Injectable()
export class PaymentGateway implements PaymentProvider {
  private readonly logger = new Logger(PaymentGateway.name);
  private readonly fallback: PaymentProvider;
  private current: PaymentProvider;

  constructor(config: ConfigService<Env, true>) {
    const keyId = config.get('PAYMENT_KEY_ID', { infer: true });
    const keySecret = config.get('PAYMENT_KEY_SECRET', { infer: true });
    const webhookSecret = config.get('PAYMENT_WEBHOOK_SECRET', { infer: true });
    this.fallback =
      config.get('PAYMENT_PROVIDER', { infer: true }) === 'razorpay'
        ? new RazorpayProvider({ keyId, keySecret, webhookSecret })
        : new MockPaymentProvider(keySecret || 'mock-key-secret', webhookSecret || 'mock-webhook-secret');
    this.current = this.fallback;
  }

  /** Uses Razorpay with these credentials, or reverts to the environment provider with `null`. */
  useRazorpay(credentials: { keyId: string; keySecret: string; webhookSecret: string } | null): void {
    const next = credentials ? new RazorpayProvider(credentials) : this.fallback;
    if (next !== this.current) this.logger.log(`Payment gateway: ${next.name}${credentials ? ` (${credentials.keyId.slice(0, 9)}…)` : ''}`);
    this.current = next;
  }

  get active(): PaymentProvider {
    return this.current;
  }

  get name(): string {
    return this.current.name;
  }

  get publicKeyId(): string | undefined {
    return this.current.publicKeyId;
  }

  createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrder> {
    return this.current.createOrder(input);
  }

  verifyPaymentSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean {
    return this.current.verifyPaymentSignature(input);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    return this.current.verifyWebhookSignature(rawBody, signature);
  }

  parseWebhook(body: unknown, eventIdHeader?: string): ParsedWebhook {
    return this.current.parseWebhook(body, eventIdHeader);
  }

  refund(input: { providerPaymentId: string; amount: number; notes?: Record<string, string> }): Promise<GatewayRefund> {
    return this.current.refund(input);
  }
}

export const paymentProviderFactory: Provider[] = [PaymentGateway, { provide: PAYMENT_PROVIDER, useExisting: PaymentGateway }];
