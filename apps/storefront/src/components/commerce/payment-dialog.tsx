'use client';

import { useEffect, useRef, useState } from 'react';
import { FlaskConical, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/interactive';
import { errorMessage } from '@/lib/api/http';
import type { PaymentSession } from '@/lib/api/account';
import { type PaymentOutcome, payWithRazorpay, simulatePayment } from '@/lib/payments';
import { formatINR } from '@/lib/utils';

/**
 * Runs an online payment for a session: Razorpay Checkout when the store uses
 * Razorpay, or a clearly labelled test payment when the API runs the mock gateway.
 */
export function PaymentDialog({
  session,
  details,
  onDone,
}: {
  session: PaymentSession | null;
  details: { storeName: string; description: string; name?: string; email?: string; phone?: string };
  onDone: (outcome: PaymentOutcome, error?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const started = useRef<string | null>(null);
  const isRazorpay = session?.checkout.provider === 'razorpay';

  useEffect(() => {
    if (!session || !isRazorpay || started.current === session.paymentId) return;
    started.current = session.paymentId;
    payWithRazorpay(session, details)
      .then((outcome) => onDone(outcome))
      .catch((error: unknown) => onDone('failed', errorMessage(error)));
  }, [session, isRazorpay, details, onDone]);

  if (!session || isRazorpay) return null;

  async function simulate(outcome: 'success' | 'failure') {
    if (!session) return;
    setBusy(true);
    try {
      onDone(await simulatePayment(session, outcome));
    } catch (error) {
      onDone('failed', errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={() => !busy && onDone('dismissed')} title="Test payment">
      <div className="space-y-5">
        <p className="bg-warning-soft text-warning flex items-start gap-2 rounded-xl p-4 text-sm">
          <FlaskConical className="mt-0.5 size-4 shrink-0" />
          This store is running in test mode. No money is taken. Choose the result to simulate.
        </p>
        <div className="flex items-baseline justify-between">
          <span className="text-muted text-sm">Amount</span>
          <span className="font-display text-3xl">{formatINR(session.amount / 100)}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button loading={busy} onClick={() => void simulate('success')}>
            <ShieldCheck className="size-4" /> Pay successfully
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => void simulate('failure')}>
            Decline payment
          </Button>
        </div>
      </div>
    </Modal>
  );
}
