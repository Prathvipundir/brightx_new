import { IntegrationError, str, type AdapterContext, type IntegrationAdapter } from '../adapter.js';

const API = 'https://api.razorpay.com/v1';

export function razorpayAuth(ctx: AdapterContext): string {
  const keyId = ctx.require('keyId');
  const keySecret = ctx.require('keySecret');
  const expected = ctx.mode === 'LIVE' ? 'rzp_live_' : 'rzp_test_';
  if (!keyId.startsWith(expected)) {
    throw new IntegrationError(`${ctx.mode === 'LIVE' ? 'Live' : 'Sandbox'} mode needs a key starting with ${expected}`, false);
  }
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

/**
 * Razorpay. Payments themselves run through the payment gateway (checkout,
 * signature verification, webhooks); this adapter manages the credentials,
 * connection test and reconciliation of payments whose callback never arrived.
 */
export const razorpayAdapter: IntegrationAdapter = {
  key: 'razorpay',
  name: 'Razorpay',
  category: 'PAYMENTS',
  description: 'UPI, cards, netbanking and wallets through Razorpay Checkout. Test mode uses rzp_test_ keys and simulated payments.',
  docsUrl: 'https://razorpay.com/docs/api/',
  sandbox: { supported: true, notes: 'Use Test Mode keys (rzp_test_…) from the Razorpay Dashboard. No real money moves.' },
  webhookPath: '/payments/webhooks/razorpay',
  fields: [
    { key: 'keyId', label: 'Key ID', type: 'text', required: true, placeholder: 'rzp_test_…', public: true },
    { key: 'keySecret', label: 'Key secret', type: 'text', secret: true, required: true },
    { key: 'webhookSecret', label: 'Webhook secret', type: 'text', secret: true, required: true, help: 'Set the same secret on the webhook in Razorpay (events: payment.captured, payment.failed, refund.processed, refund.failed).' },
  ],
  operations: [
    { key: 'payments.reconcile', label: 'Reconcile pending payments', description: 'Asks Razorpay about payment attempts still pending here and records captures or failures.', manual: true, everyMinutes: 15 },
  ],
  async testConnection(ctx) {
    const auth = razorpayAuth(ctx);
    if (!str(ctx.credentials['webhookSecret'])) return { ok: false, message: 'Webhook secret is missing' };
    const res = await ctx.http<{ count: number }>({ url: `${API}/payments?count=1`, headers: { Authorization: auth } });
    return { ok: true, message: `Connected to Razorpay ${ctx.mode === 'LIVE' ? 'live' : 'test'} mode`, details: { recentPayments: res.data.count } };
  },
  async run(ctx, operation, input) {
    if (operation !== 'payments.reconcile') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const auth = razorpayAuth(ctx);
    const orders = (input['providerOrderIds'] as string[] | undefined) ?? [];
    let succeeded = 0;
    let failed = 0;
    const results: { providerOrderId: string; status: string; paymentId?: string; amount?: number }[] = [];
    for (const providerOrderId of orders) {
      try {
        const res = await ctx.http<{ items: { id: string; status: string; amount: number }[] }>({
          url: `${API}/orders/${encodeURIComponent(providerOrderId)}/payments`,
          headers: { Authorization: auth },
        });
        const captured = res.data.items.find((p) => p.status === 'captured');
        const failedPayment = res.data.items.find((p) => p.status === 'failed');
        results.push(
          captured
            ? { providerOrderId, status: 'captured', paymentId: captured.id, amount: captured.amount }
            : failedPayment && res.data.items.every((p) => p.status === 'failed')
              ? { providerOrderId, status: 'failed', paymentId: failedPayment.id }
              : { providerOrderId, status: 'pending' },
        );
        succeeded += 1;
      } catch (error) {
        failed += 1;
        await ctx.log('WARN', `Could not reconcile ${providerOrderId}: ${(error as Error).message}`);
      }
    }
    return { itemsTotal: orders.length, itemsSucceeded: succeeded, itemsFailed: failed, message: `Checked ${orders.length} pending payment(s)`, output: { results } };
  },
};
