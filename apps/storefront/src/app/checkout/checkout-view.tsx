'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, Banknote, Check, Landmark, Lock, ShieldCheck, ShoppingBag, Smartphone, Wallet, Zap, CreditCard } from 'lucide-react';
import { CouponForm, GiftWrapOption, TotalsTable } from '@/components/commerce/order-summary';
import { PaymentDialog } from '@/components/commerce/payment-dialog';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox, RadioCard, SelectField, TextField } from '@/components/ui/form';
import { EmptyState, Skeleton } from '@/components/ui/primitives';
import { useHydrated } from '@/components/ui/interactive';
import {
  type AddressDraft,
  type AddressLabel,
  createAddress,
  EMPTY_ADDRESS,
  getQuote,
  INDIAN_STATES,
  LABELS,
  listAddresses,
  newIdempotencyKey,
  type PaymentMethod,
  type PaymentSession,
  placeOrder,
  type Quote,
  validateAddress,
} from '@/lib/api/account';
import { ApiError, errorMessage } from '@/lib/api/http';
import type { PaymentOutcome } from '@/lib/payments';
import { useShop } from '@/lib/store';
import type { Address, PublicConfig } from '@/lib/types';
import { addBusinessDays, cn, formatDate, formatINR } from '@/lib/utils';

export function AddressFields({
  value,
  onChange,
  errors,
}: {
  value: AddressDraft;
  onChange: (value: AddressDraft) => void;
  errors: Record<string, string>;
}) {
  const set = (key: keyof AddressDraft) => (event: { target: { value: string } }) =>
    onChange({ ...value, [key]: event.target.value });
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <TextField label="Full name" autoComplete="name" value={value.name} onChange={set('name')} error={errors.name} />
      <TextField
        label="Mobile number"
        type="tel"
        autoComplete="tel"
        placeholder="98765 43210"
        value={value.phone}
        onChange={set('phone')}
        error={errors.phone}
      />
      <TextField
        label="Flat, house no., building"
        autoComplete="address-line1"
        className="sm:col-span-2"
        value={value.line1}
        onChange={set('line1')}
        error={errors.line1}
      />
      <TextField
        label="Area, street, landmark"
        autoComplete="address-line2"
        optional
        className="sm:col-span-2"
        value={value.line2}
        onChange={set('line2')}
      />
      <TextField
        label="PIN code"
        inputMode="numeric"
        maxLength={6}
        autoComplete="postal-code"
        value={value.pincode}
        onChange={(event) => onChange({ ...value, pincode: event.target.value.replace(/\D/g, '') })}
        error={errors.pincode}
      />
      <TextField label="City" autoComplete="address-level2" value={value.city} onChange={set('city')} error={errors.city} />
      <SelectField
        label="State"
        placeholder="Choose a state"
        options={INDIAN_STATES}
        value={value.state}
        onChange={set('state')}
        error={errors.state}
      />
      <div className="flex flex-col gap-2">
        <span className="text-ink-soft text-xs font-medium tracking-wide">Address type</span>
        <div className="flex h-12 gap-2">
          {(Object.keys(LABELS) as AddressLabel[]).map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => onChange({ ...value, label })}
              aria-pressed={value.label === label}
              className={cn(
                'flex-1 rounded-xl text-sm ring-1 transition-colors',
                value.label === label ? 'bg-forest text-ivory ring-forest' : 'bg-paper ring-line hover:ring-forest',
              )}
            >
              {LABELS[label]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Step({ number, title, done, children, aside }: { number: number; title: string; done?: boolean; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="bg-paper ring-line rounded-[var(--radius-card)] p-5 ring-1 md:p-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h2 className="flex items-center gap-3 text-xl font-medium">
          <span
            className={cn(
              'grid size-8 place-items-center rounded-full text-xs transition-colors',
              done ? 'bg-success text-ivory' : 'bg-forest text-ivory',
            )}
          >
            {done ? <Check className="size-4" /> : number}
          </span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const METHOD_INFO: Record<PaymentMethod, { title: string; description: string; icon: ReactNode }> = {
  UPI: { title: 'UPI', description: 'Google Pay, PhonePe, Paytm or any UPI app', icon: <Smartphone className="size-5" /> },
  CARD: { title: 'Credit or debit card', description: 'Visa, Mastercard, RuPay and more', icon: <CreditCard className="size-5" /> },
  NETBANKING: { title: 'Net banking', description: 'All major Indian banks', icon: <Landmark className="size-5" /> },
  WALLET: { title: 'Wallets', description: 'Paytm, PhonePe, Amazon Pay and more', icon: <Wallet className="size-5" /> },
  COD: { title: 'Cash on delivery', description: 'Pay with cash or UPI when your order arrives', icon: <Banknote className="size-5" /> },
};

const shortDate = (days: number) =>
  formatDate(addBusinessDays(new Date(), days).toISOString(), { weekday: 'short', day: 'numeric', month: 'short' });

export function CheckoutView({ config }: { config: PublicConfig }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useShop((state) => state.user);
  const cart = useShop((state) => state.cart);
  const cartBusy = useShop((state) => state.cartBusy);
  const loadCart = useShop((state) => state.loadCart);
  const toast = useShop((state) => state.toast);

  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [selected, setSelected] = useState<string>('new');
  const [draft, setDraft] = useState<AddressDraft>(EMPTY_ADDRESS);
  const [saveAsDefault, setSaveAsDefault] = useState(true);
  const [express, setExpress] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [usePoints, setUsePoints] = useState(false);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [payment, setPayment] = useState<{ session: PaymentSession; number: string } | null>(null);
  const idempotencyKey = useRef<string | null>(null);

  // Saved addresses, with the default preselected.
  useEffect(() => {
    if (!user) return;
    listAddresses()
      .then((list) => {
        setAddresses(list);
        const preferred = list.find((item) => item.isDefault) ?? list[0];
        if (preferred) setSelected(preferred.id);
      })
      .catch(() => setAddresses([]));
  }, [user]);

  const addressId = selected === 'new' ? undefined : selected;
  const pointsToRedeem = usePoints && quote?.points ? quote.points.maxRedeemable : 0;
  const cartVersion = cart ? `${cart.totals.grandTotal}:${cart.totals.itemCount}:${cart.couponCode ?? ''}:${cart.giftWrap}` : '';

  // Live quote: totals, delivery, payment options and blocking issues.
  useEffect(() => {
    if (!user || !cart?.items.length) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setQuoting(true);
      getQuote({ addressId, paymentMethod: method, express, pointsToRedeem: pointsToRedeem || undefined }, controller.signal)
        .then((next) => {
          setQuote(next);
          // Fall back to a payment method that is available (e.g. COD over its limit).
          if (!next.paymentMethods.some((option) => option.method === method && option.available)) {
            const fallback = next.paymentMethods.find((option) => option.available);
            if (fallback) setMethod(fallback.method);
          }
          if (express && next.serviceability && !next.serviceability.expressAvailable) setExpress(false);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) toast({ title: 'Could not update totals', description: errorMessage(error), tone: 'error' });
        })
        .finally(() => !controller.signal.aborted && setQuoting(false));
    }, 150);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [user, addressId, method, express, pointsToRedeem, cartVersion, cart?.items.length, toast]);


  const finish = useCallback(
    (number: string, outcome: PaymentOutcome, error?: string) => {
      setPayment(null);
      idempotencyKey.current = null;
      void loadCart();
      if (outcome === 'paid') {
        router.push(`/checkout/success?order=${encodeURIComponent(number)}`);
        return;
      }
      toast({
        title: outcome === 'dismissed' ? 'Payment not completed' : 'Payment failed',
        description: error ?? 'Your order is saved. You can pay for it from your order page.',
        tone: 'error',
      });
      router.push(`/account/orders/${encodeURIComponent(number)}?payment=pending`);
    },
    [loadCart, router, toast],
  );

  const paymentDetails = useMemo(
    () => ({ storeName: config.storeName, description: 'Order payment', name: user?.name, email: user?.email }),
    [config.storeName, user?.name, user?.email],
  );

  if (!hydrated || (cart === null && cartBusy)) {
    return (
      <div className="grid gap-10 lg:grid-cols-[1fr_420px]">
        <Skeleton className="h-[600px] rounded-[var(--radius-card)]" />
        <Skeleton className="h-96 rounded-[var(--radius-card)]" />
      </div>
    );
  }

  if (!user) {
    return (
      <EmptyState
        icon={<Lock className="size-6" />}
        title="Sign in to check out"
        description="Sign in or create an account to place your order and track it later. Your cart is kept."
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <ButtonLink href="/login?next=/checkout">Sign in</ButtonLink>
            <ButtonLink href="/register?next=/checkout" variant="secondary">
              Create an account
            </ButtonLink>
          </div>
        }
      />
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag className="size-6" />}
        title="Your cart is empty"
        description="Add a few essentials, then come back to check out."
        action={<ButtonLink href="/products">Start shopping</ButtonLink>}
      />
    );
  }

  const totals = quote?.totals ?? cart.totals;
  const serviceability = quote?.serviceability ?? null;
  const pointsOption =
    quote?.points && quote.points.maxRedeemable >= Math.max(1, config.minRedeemPoints) ? quote.points : null;
  const blocking = quote?.issues ?? [];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = selected === 'new' ? validateAddress(draft) : {};
    setErrors(next);
    if (Object.keys(next).length) {
      setTimeout(() => document.querySelector('[aria-invalid="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    setPlacing(true);
    try {
      let shipTo = addressId;
      if (!shipTo) {
        const created = await createAddress(draft, saveAsDefault || !addresses?.length);
        setAddresses((list) => [...(list ?? []), created]);
        setSelected(created.id);
        shipTo = created.id;
      }
      // Re-quote for the final address so the shopper pays exactly what they saw.
      const final = await getQuote({ addressId: shipTo, paymentMethod: method, express, pointsToRedeem: pointsToRedeem || undefined });
      setQuote(final);
      if (!final.canPlaceOrder) {
        toast({ title: 'Please review your order', description: final.issues.join(' '), tone: 'error' });
        return;
      }
      const result = await placeOrder(
        {
          addressId: shipTo,
          paymentMethod: method,
          express,
          pointsToRedeem: pointsToRedeem || undefined,
          expectedTotal: final.expectedTotal,
          note: note.trim() || undefined,
        },
        (idempotencyKey.current ??= newIdempotencyKey()),
      );
      if (result.payment) {
        setPayment({ session: result.payment, number: result.order.number });
      } else if (result.paymentError) {
        finish(result.order.number, 'failed', result.paymentError);
      } else {
        finish(result.order.number, 'paid');
      }
    } catch (error) {
      const message =
        error instanceof ApiError && error.status === 409
          ? 'Prices or stock changed while you were checking out. Please review the updated totals.'
          : errorMessage(error);
      toast({ title: 'Could not place your order', description: message, tone: 'error' });
      void loadCart();
    } finally {
      setPlacing(false);
    }
  }

  return (
    <>
      <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-8 lg:grid-cols-[1fr_420px] lg:gap-12">
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="font-display text-display-md">Checkout</h1>
            <p className="text-muted flex items-center gap-2 text-xs">
              <Lock className="size-3.5" /> Secure checkout
            </p>
          </div>

          <Step number={1} title="Delivery address" done={selected !== 'new'}>
            {addresses === null ? (
              <Skeleton className="h-28 rounded-2xl" />
            ) : (
              addresses.length > 0 && (
                <div className="mb-6 grid gap-3 sm:grid-cols-2">
                  {addresses.map((item) => (
                    <RadioCard
                      key={item.id}
                      name="address"
                      value={item.id}
                      checked={selected === item.id}
                      onChange={setSelected}
                      title={
                        <span className="flex items-center gap-2">
                          {item.name}
                          <span className="bg-sand rounded-full px-2 py-0.5 text-[10px] tracking-wider uppercase">{item.label}</span>
                        </span>
                      }
                      description={`${item.line1}, ${item.line2 ? `${item.line2}, ` : ''}${item.city}, ${item.state} ${item.pincode} · ${item.phone}`}
                    />
                  ))}
                  <RadioCard
                    name="address"
                    value="new"
                    checked={selected === 'new'}
                    onChange={setSelected}
                    title="+ Add a new address"
                    description="Deliver somewhere else"
                  />
                </div>
              )
            )}
            {selected === 'new' && addresses !== null && (
              <div className="animate-fade-in space-y-5">
                <AddressFields value={draft} onChange={setDraft} errors={errors} />
                {addresses.length > 0 && (
                  <Checkbox
                    label="Make this my default address"
                    checked={saveAsDefault}
                    onChange={(event) => setSaveAsDefault(event.target.checked)}
                  />
                )}
              </div>
            )}
            {serviceability && (
              <p
                className={cn('mt-5 flex items-center gap-2 text-sm', serviceability.serviceable ? 'text-success' : 'text-danger')}
                aria-live="polite"
              >
                {serviceability.serviceable ? <Check className="size-4" /> : <AlertCircle className="size-4" />}
                {serviceability.serviceable
                  ? `Delivers by ${shortDate(express ? serviceability.expressDays : serviceability.estimatedDays)}`
                  : (serviceability.message ?? 'We do not deliver to this PIN code yet.')}
              </p>
            )}
          </Step>

          {serviceability?.expressAvailable && config.expressShippingFee > 0 && (
            <Step number={2} title="Delivery speed">
              <div className="grid gap-3 sm:grid-cols-2">
                <RadioCard
                  name="delivery"
                  value="standard"
                  checked={!express}
                  onChange={() => setExpress(false)}
                  title="Standard"
                  description={`Arrives by ${shortDate(serviceability.estimatedDays)}`}
                  aside={totals.freeShipping ? 'Free' : formatINR(config.flatShippingRate)}
                />
                <RadioCard
                  name="delivery"
                  value="express"
                  checked={express}
                  onChange={() => setExpress(true)}
                  icon={<Zap className="size-4" />}
                  title="Express"
                  description={`Arrives by ${shortDate(serviceability.expressDays)}`}
                  aside={`+${formatINR(config.expressShippingFee)}`}
                />
              </div>
            </Step>
          )}

          <Step number={serviceability?.expressAvailable && config.expressShippingFee > 0 ? 3 : 2} title="Payment">
            <div className="space-y-3">
              {(quote?.paymentMethods ?? []).map((option) => {
                const info = METHOD_INFO[option.method];
                return (
                  <div key={option.method} className={cn(!option.available && 'pointer-events-none opacity-50')}>
                    <RadioCard
                      name="payment"
                      value={option.method}
                      checked={method === option.method}
                      onChange={(value) => setMethod(value as PaymentMethod)}
                      icon={info.icon}
                      title={info.title}
                      description={
                        option.available
                          ? info.description
                          : option.method === 'COD'
                            ? `Not available for this order${config.codLimit ? ` (orders up to ${formatINR(config.codLimit)})` : ''}`
                            : 'Not available'
                      }
                      aside={option.fee > 0 ? `+${formatINR(option.fee)}` : undefined}
                    />
                  </div>
                );
              })}
              {!quote && <Skeleton className="h-40 rounded-2xl" />}
            </div>
            {method !== 'COD' && (
              <p className="text-muted mt-4 text-xs">You will complete the payment securely on the next screen.</p>
            )}
            {pointsOption && (
              <div className="border-line mt-6 border-t pt-6">
                <Checkbox
                  label={`Use ${pointsOption.maxRedeemable.toLocaleString('en-IN')} reward points (save ${formatINR(pointsOption.maxRedeemable * pointsOption.pointValue)})`}
                  description={`You have ${pointsOption.balance.toLocaleString('en-IN')} points.`}
                  checked={usePoints}
                  onChange={(event) => setUsePoints(event.target.checked)}
                />
              </div>
            )}
            <div className="border-line mt-6 border-t pt-6">
              <TextField
                label="Delivery instructions"
                optional
                maxLength={500}
                placeholder="E.g. leave with the security guard"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          </Step>

          <p className="text-muted flex items-start gap-2 text-xs leading-5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" />
            <span>
              By placing your order you agree to our{' '}
              <Link href="/terms" className="underline">
                Terms
              </Link>
              ,{' '}
              <Link href="/returns" className="underline">
                Return policy
              </Link>{' '}
              and{' '}
              <Link href="/privacy" className="underline">
                Privacy policy
              </Link>
              .
            </span>
          </p>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="Order summary">
          <div className="bg-paper ring-line space-y-6 rounded-[var(--radius-card)] p-6 ring-1 md:p-8">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">Your order</h2>
              <Link href="/cart" className="text-forest text-sm underline underline-offset-4">
                Edit cart
              </Link>
            </div>
            <ul className="max-h-72 space-y-4 overflow-y-auto pt-2 pr-2">
              {cart.items.map((line) => (
                <li key={line.id} className="flex items-center gap-4">
                  <div className="bg-sand relative size-16 shrink-0 rounded-xl">
                    {line.product.image && (
                      <Image src={line.product.image} alt="" fill sizes="64px" className="rounded-xl object-contain p-1" />
                    )}
                    <span className="bg-forest text-ivory absolute -top-2 -right-2 grid size-5 place-items-center rounded-full text-[10px]">
                      {line.quantity}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{line.product.name}</p>
                    <p className="text-muted text-xs">{line.title}</p>
                    {line.issue && <p className="text-danger text-xs">{line.issue}</p>}
                  </div>
                  <p className="text-sm">{formatINR(line.lineTotal)}</p>
                </li>
              ))}
            </ul>
            <CouponForm cart={cart} />
            <GiftWrapOption cart={cart} fee={config.giftWrapFee} />
            <div className={cn('transition-opacity', quoting && 'opacity-60')}>
              <TotalsTable totals={totals} />
            </div>
            {blocking.length > 0 && (
              <ul className="bg-danger-soft text-danger space-y-1 rounded-xl p-4 text-sm" role="alert">
                {blocking.map((issue) => (
                  <li key={issue} className="flex gap-2">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" /> {issue}
                  </li>
                ))}
              </ul>
            )}
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={placing}
              disabled={!quote || quoting || (selected !== 'new' && blocking.length > 0)}
            >
              {placing ? 'Placing order…' : `${method === 'COD' ? 'Place order' : 'Pay'} · ${formatINR(totals.grandTotal)}`}
            </Button>
          </div>
        </aside>
      </form>

      <PaymentDialog
        session={payment?.session ?? null}
        details={paymentDetails}
        onDone={(outcome, error) => payment && finish(payment.number, outcome, error)}
      />
    </>
  );
}
