import { checkCoupon, type CouponContext, type CouponRecord } from './coupon-rules.js';

const base: CouponRecord = {
  code: 'WELCOME', status: 'ACTIVE', startsAt: null, endsAt: null, usageLimit: 0, usedCount: 0,
  perCustomerLimit: 0, minOrderAmount: 0, firstOrderOnly: false, customerId: null,
};
const ctx: CouponContext = { now: new Date('2026-06-01'), subtotal: 100_000, eligibleSubtotal: 100_000, customerId: 'c1', customerOrders: 0, customerRedemptions: 0 };
const reason = (r: ReturnType<typeof checkCoupon>) => (r.ok ? 'ok' : r.reason);

describe('checkCoupon', () => {
  it('accepts a valid coupon', () => expect(checkCoupon(base, ctx)).toEqual({ ok: true }));
  it('rejects disabled, future, expired and exhausted coupons', () => {
    expect(reason(checkCoupon({ ...base, status: 'DISABLED' }, ctx))).toMatch(/no longer active/);
    expect(reason(checkCoupon({ ...base, startsAt: new Date('2026-07-01') }, ctx))).toMatch(/not active yet/);
    expect(reason(checkCoupon({ ...base, endsAt: new Date('2026-05-01') }, ctx))).toMatch(/expired/);
    expect(reason(checkCoupon({ ...base, usageLimit: 5, usedCount: 5 }, ctx))).toMatch(/usage limit/);
  });
  it('enforces per-customer, first-order, owner and minimum rules', () => {
    expect(reason(checkCoupon({ ...base, perCustomerLimit: 1 }, { ...ctx, customerRedemptions: 1 }))).toMatch(/already used/);
    expect(reason(checkCoupon({ ...base, perCustomerLimit: 1 }, { ...ctx, customerId: null }))).toMatch(/Sign in/);
    expect(reason(checkCoupon({ ...base, firstOrderOnly: true }, { ...ctx, customerOrders: 2 }))).toMatch(/first order/);
    expect(reason(checkCoupon({ ...base, customerId: 'other' }, ctx))).toMatch(/another account/);
    expect(reason(checkCoupon({ ...base, minOrderAmount: 150_000 }, ctx))).toMatch(/₹500 more/);
    expect(reason(checkCoupon(base, { ...ctx, eligibleSubtotal: 0 }))).toMatch(/doesn't apply/);
  });
});
