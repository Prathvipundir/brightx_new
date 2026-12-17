'use client';

import { useState } from 'react';
import { Gift, Tag, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/form';
import { useShop } from '@/lib/store';
import type { Cart, Totals } from '@/lib/types';
import { cn, formatINR } from '@/lib/utils';

export function CouponForm({ cart }: { cart: Cart }) {
  const apply = useShop((state) => state.applyCoupon);
  const remove = useShop((state) => state.removeCoupon);
  const busy = useShop((state) => state.cartBusy);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit() {
    const value = code.trim();
    if (!value) return;
    const result = await apply(value);
    setMessage({ ok: result.ok, text: result.message });
    if (result.ok) setCode('');
  }

  const applied = cart.coupon.code;
  if (applied) {
    return (
      <div>
        <div
          className={cn(
            'flex items-center justify-between rounded-xl px-4 py-3 text-sm',
            cart.coupon.valid ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning',
          )}
        >
          <span className="flex items-center gap-2">
            <Tag className="size-4" /> <strong>{applied}</strong>{' '}
            {cart.coupon.automatic ? 'offer applied' : cart.coupon.valid ? 'applied' : 'not applicable'}
          </span>
          {!cart.coupon.automatic && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void remove();
                setMessage(null);
              }}
              className="flex items-center gap-1 text-xs underline underline-offset-4"
            >
              <X className="size-3" /> Remove
            </button>
          )}
        </div>
        {cart.coupon.message && <p className="text-muted mt-2 text-xs">{cart.coupon.message}</p>}
      </div>
    );
  }

  return (
    <div>
      {/* A group rather than a <form>: this also renders inside the checkout form, and forms can't nest. */}
      <div role="group" aria-label="Discount code" className="flex gap-2">
        <label htmlFor="coupon" className="sr-only">
          Discount code
        </label>
        <input
          id="coupon"
          value={code}
          autoComplete="off"
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void submit();
            }
          }}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          placeholder="Discount code"
          className="bg-ivory ring-line focus:ring-forest h-11 min-w-0 flex-1 rounded-full px-4 text-sm tracking-wider uppercase ring-1 placeholder:tracking-normal placeholder:normal-case focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!code || busy}
          className="bg-forest text-ivory hover:bg-forest-dark h-11 rounded-full px-5 text-sm font-medium transition-colors disabled:opacity-40"
        >
          Apply
        </button>
      </div>
      {message && (
        <p className={cn('mt-2 text-xs', message.ok ? 'text-success' : 'text-danger')} role="status">
          {message.text}
        </p>
      )}
    </div>
  );
}

export function GiftWrapOption({ cart, fee }: { cart: Cart; fee: number }) {
  const setGiftWrap = useShop((state) => state.setGiftWrap);
  const busy = useShop((state) => state.cartBusy);
  if (fee <= 0) return null;
  return (
    <div className="bg-mint-soft flex items-start gap-3 rounded-xl p-4">
      <Gift className="text-forest mt-0.5 size-5 shrink-0" strokeWidth={1.5} />
      <Checkbox
        checked={cart.giftWrap}
        disabled={busy}
        onChange={(event) => void setGiftWrap(event.target.checked)}
        label={`Add gift wrap (${formatINR(fee)})`}
        description="Prices are hidden on the invoice."
      />
    </div>
  );
}

export function TotalsTable({ totals }: { totals: Totals }) {
  const rows: [string, string, string?][] = [];
  if (totals.mrpTotal > totals.subtotal) {
    rows.push(['MRP total', formatINR(totals.mrpTotal)]);
    rows.push(['Discount on MRP', `−${formatINR(totals.mrpTotal - totals.subtotal)}`, 'text-success']);
  }
  rows.push(['Subtotal', formatINR(totals.subtotal)]);
  if (totals.couponDiscount)
    rows.push([
      totals.couponCode ? `Code ${totals.couponCode}` : 'Offer',
      `−${formatINR(totals.couponDiscount)}`,
      'text-success',
    ]);
  if (totals.pointsDiscount)
    rows.push([`Points (${totals.pointsRedeemed})`, `−${formatINR(totals.pointsDiscount)}`, 'text-success']);
  rows.push([
    'Shipping',
    totals.shipping === 0 ? 'Free' : formatINR(totals.shipping),
    totals.shipping === 0 ? 'text-success' : undefined,
  ]);
  if (totals.giftWrap) rows.push(['Gift wrap', formatINR(totals.giftWrap)]);
  if (totals.codFee) rows.push(['Cash on delivery fee', formatINR(totals.codFee)]);

  return (
    <div>
      <dl className="space-y-2.5 text-sm">
        {rows.map(([label, value, tone]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted">{label}</dt>
            <dd className={tone}>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="border-line mt-4 flex items-baseline justify-between border-t pt-4">
        <span className="text-sm font-medium">Total</span>
        <span className="font-display text-3xl">{formatINR(totals.grandTotal)}</span>
      </div>
      <p className="text-muted mt-1 text-right text-xs">
        Inclusive of GST{totals.taxTotal ? ` (${formatINR(totals.taxTotal)})` : ''}
      </p>
      {totals.savings > 0 && (
        <p className="bg-success-soft text-success mt-4 rounded-xl px-4 py-2.5 text-center text-xs">
          You are saving {formatINR(totals.savings)} on this order
        </p>
      )}
    </div>
  );
}
