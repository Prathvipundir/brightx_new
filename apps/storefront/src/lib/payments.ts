'use client';

import { api } from '@/lib/store';
import type { PaymentSession } from '@/lib/api/account';

export type PaymentOutcome = 'paid' | 'failed' | 'dismissed';

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', handler: (response: { error?: { description?: string } }) => void): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let razorpayScript: Promise<void> | null = null;

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  razorpayScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayScript = null;
      reject(new Error('Could not load the payment window. Check your connection and try again.'));
    };
    document.body.appendChild(script);
  });
  return razorpayScript;
}

/** Tells the API the payment succeeded; the API verifies the signature before marking it paid. */
export async function confirmPayment(providerOrderId: string, providerPaymentId: string, signature: string) {
  return api<{ number: string; status: string; paymentStatus: string }>('/payments/confirm', {
    method: 'POST',
    body: { providerOrderId, providerPaymentId, signature },
  });
}

export async function reportPaymentFailure(providerOrderId: string, reason: string) {
  try {
    await api('/payments/failure', { method: 'POST', body: { providerOrderId, reason: reason.slice(0, 300) } });
  } catch {
    // Best effort: the reconciliation job also catches failed payments.
  }
}

/** Opens Razorpay Checkout for the session and resolves once the shopper finishes. */
export async function payWithRazorpay(
  session: PaymentSession,
  details: { storeName: string; description: string; name?: string; email?: string; phone?: string },
): Promise<PaymentOutcome> {
  await loadRazorpay();
  const Razorpay = window.Razorpay;
  if (!Razorpay || !session.checkout.keyId) throw new Error('Online payment is not available right now.');
  return new Promise<PaymentOutcome>((resolve) => {
    let settled = false;
    const finish = (outcome: PaymentOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };
    const checkout = new Razorpay({
      key: session.checkout.keyId,
      order_id: session.checkout.orderId,
      amount: session.checkout.amount,
      currency: session.checkout.currency,
      name: details.storeName,
      description: details.description,
      prefill: { name: details.name, email: details.email, contact: details.phone },
      theme: { color: '#1e4d3b' },
      handler: (response: RazorpayResponse) => {
        confirmPayment(response.razorpay_order_id, response.razorpay_payment_id, response.razorpay_signature)
          .then(() => finish('paid'))
          .catch(() => finish('failed'));
      },
      modal: { ondismiss: () => finish('dismissed') },
    });
    checkout.on('payment.failed', (response) => {
      void reportPaymentFailure(session.checkout.orderId, response.error?.description ?? 'Payment failed');
    });
    checkout.open();
  });
}

/** Development gateway: the API signs a simulated result, which is then confirmed like a real one. */
export async function simulatePayment(session: PaymentSession, outcome: 'success' | 'failure'): Promise<PaymentOutcome> {
  const result = await api<{ providerOrderId: string; providerPaymentId: string; signature: string }>('/payments/simulate', {
    method: 'POST',
    body: { providerOrderId: session.checkout.orderId, outcome },
  });
  if (outcome === 'failure') {
    await reportPaymentFailure(session.checkout.orderId, 'Test payment declined');
    return 'failed';
  }
  await confirmPayment(result.providerOrderId, result.providerPaymentId, result.signature);
  return 'paid';
}
