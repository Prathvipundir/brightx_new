/** Coupon eligibility (pure, unit-tested). */

export interface CouponRecord {
  code: string | null;
  status: 'ACTIVE' | 'DISABLED';
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number;
  usedCount: number;
  perCustomerLimit: number;
  minOrderAmount: number;
  firstOrderOnly: boolean;
  customerId: string | null;
}

export interface CouponContext {
  now: Date;
  subtotal: number;
  /** Subtotal of lines the coupon applies to. */
  eligibleSubtotal: number;
  customerId?: string | null;
  /** Non-cancelled orders the customer has placed. */
  customerOrders: number;
  /** Times this customer has used this coupon (not voided). */
  customerRedemptions: number;
}

export type CouponCheck = { ok: true } | { ok: false; reason: string };

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function checkCoupon(coupon: CouponRecord, ctx: CouponContext): CouponCheck {
  const fail = (reason: string): CouponCheck => ({ ok: false, reason });
  if (coupon.status !== 'ACTIVE') return fail('This code is no longer active');
  if (coupon.startsAt && coupon.startsAt > ctx.now) return fail('This code is not active yet');
  if (coupon.endsAt && coupon.endsAt < ctx.now) return fail('This code has expired');
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
    return fail('This code has reached its usage limit');
  }
  if (coupon.customerId && coupon.customerId !== ctx.customerId) {
    return fail(ctx.customerId ? 'This code belongs to another account' : 'Sign in to use this code');
  }
  if (coupon.firstOrderOnly || coupon.perCustomerLimit > 0) {
    if (!ctx.customerId) return fail('Sign in to use this code');
  }
  if (coupon.firstOrderOnly && ctx.customerOrders > 0) return fail('This code is for your first order only');
  if (coupon.perCustomerLimit > 0 && ctx.customerRedemptions >= coupon.perCustomerLimit) {
    return fail("You've already used this code");
  }
  if (ctx.subtotal < coupon.minOrderAmount) {
    return fail(`Add items worth ${rupees(coupon.minOrderAmount - ctx.subtotal)} more to use this code`);
  }
  if (ctx.eligibleSubtotal <= 0) return fail("This code doesn't apply to the items in your bag");
  return { ok: true };
}
