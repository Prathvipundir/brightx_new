import { splitGst, isIntraState } from '../catalog/gst/gst.math.js';
import { allocate, couponDiscount, priceOrder, type CouponEffect, type PricingConfig, type PricingLine } from './pricing-engine.js';

const config: PricingConfig = {
  freeShippingThreshold: 99_900,
  flatShippingRate: 9_900,
  expressShippingFee: 14_900,
  codFee: 4_900,
  giftWrapFee: 4_900,
  pricesIncludeTax: true,
  pointValuePaise: 25,
};
const line = (key: string, unitPrice: number, quantity = 1, extra: Partial<PricingLine> = {}): PricingLine => ({
  key, unitPrice, mrp: unitPrice, quantity, gstRateBps: 1_200, categoryId: 'c1', brandId: 'b1', ...extra,
});
const coupon = (extra: Partial<CouponEffect>): CouponEffect => ({
  code: 'SAVE', type: 'PERCENT', value: 1_000, maxDiscount: 0, scope: 'ALL', categoryIds: [], brandIds: [], ...extra,
});

describe('GST', () => {
  it('splits inclusive amounts into taxable + CGST/SGST intra-state', () => {
    const g = splitGst({ amount: 112_000, rateBps: 1_200, inclusive: true, intraState: true });
    expect(g).toEqual({ taxable: 100_000, tax: 12_000, cgst: 6_000, sgst: 6_000, igst: 0, total: 112_000 });
  });
  it('charges IGST inter-state and adds tax on exclusive amounts', () => {
    const g = splitGst({ amount: 100_000, rateBps: 500, inclusive: false, intraState: false });
    expect(g).toEqual({ taxable: 100_000, tax: 5_000, cgst: 0, sgst: 0, igst: 5_000, total: 105_000 });
  });
  it('keeps CGST + SGST equal to the tax for odd paise', () => {
    const g = splitGst({ amount: 1_001, rateBps: 1_200, inclusive: true, intraState: true });
    expect(g.cgst + g.sgst).toBe(g.tax);
    expect(g.taxable + g.tax).toBe(1_001);
  });
  it('rejects negative input and compares states loosely', () => {
    expect(() => splitGst({ amount: -1, rateBps: 0, inclusive: true, intraState: true })).toThrow(RangeError);
    expect(isIntraState('Maharashtra', ' maharashtra ')).toBe(true);
    expect(isIntraState('Maharashtra', 'Karnataka')).toBe(false);
  });
});

describe('allocate', () => {
  it('distributes exactly the amount, remainder to the largest weight', () => {
    const shares = allocate(100, [1, 1, 1]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
    expect(allocate(10, [0, 0])).toEqual([0, 0]);
    expect(allocate(7, [3, 0, 1])).toEqual([6, 0, 1]);
  });
});

describe('couponDiscount', () => {
  it('caps percent coupons and limits fixed coupons to the eligible subtotal', () => {
    expect(couponDiscount(coupon({ value: 2_000, maxDiscount: 10_000 }), 100_000)).toBe(10_000);
    expect(couponDiscount(coupon({ value: 2_000 }), 100_000)).toBe(20_000);
    expect(couponDiscount(coupon({ type: 'FIXED', value: 50_000 }), 30_000)).toBe(30_000);
    expect(couponDiscount(coupon({ type: 'FREE_SHIPPING', value: 0 }), 30_000)).toBe(0);
    expect(couponDiscount(null, 30_000)).toBe(0);
  });
});

describe('priceOrder', () => {
  it('charges shipping below the free threshold, COD fee and gift wrap', () => {
    const r = priceOrder({ lines: [line('a', 50_000)], config, intraState: true, paymentMethod: 'COD', giftWrap: true });
    expect(r.subtotal).toBe(50_000);
    expect(r.shipping).toBe(9_900);
    expect(r.codFee).toBe(4_900);
    expect(r.giftWrap).toBe(4_900);
    expect(r.grandTotal).toBe(50_000 + 9_900 + 4_900 + 4_900);
    expect(r.amountToFreeShipping).toBe(49_900);
  });

  it('applies coupon then points, allocates discounts to lines and keeps totals consistent', () => {
    const r = priceOrder({
      lines: [line('a', 120_000), line('b', 30_000, 2, { categoryId: 'c2' })],
      coupon: coupon({ value: 1_000, scope: 'CATEGORIES', categoryIds: ['c1'] }),
      pointsToRedeem: 400,
      config,
      intraState: false,
    });
    expect(r.couponDiscount).toBe(12_000);
    expect(r.pointsDiscount).toBe(400 * 25);
    expect(r.lines.reduce((s, l) => s + l.discount, 0)).toBe(r.discountTotal);
    expect(r.lines.reduce((s, l) => s + l.total, 0)).toBe(r.subtotal - r.discountTotal);
    expect(r.lines.every((l) => l.cgst === 0 && l.igst === l.tax)).toBe(true);
    expect(r.freeShipping).toBe(true);
    expect(r.grandTotal).toBe(r.subtotal - r.discountTotal);
  });

  it('never redeems more points than the goods are worth', () => {
    const r = priceOrder({ lines: [line('a', 1_000)], pointsToRedeem: 10_000, config, intraState: true });
    expect(r.pointsRedeemed).toBe(40);
    expect(r.lines[0]!.total).toBe(0);
    expect(r.grandTotal).toBe(9_900);
  });

  it('adds tax on top when prices exclude tax', () => {
    const r = priceOrder({ lines: [line('a', 100_000)], config: { ...config, pricesIncludeTax: false }, intraState: true });
    expect(r.taxTotal).toBe(12_000);
    expect(r.grandTotal).toBe(112_000);
  });

  it('gives free shipping for a free-shipping coupon and nothing for an empty cart', () => {
    expect(priceOrder({ lines: [line('a', 10_000)], coupon: coupon({ type: 'FREE_SHIPPING', value: 0 }), config, intraState: true }).shipping).toBe(0);
    expect(priceOrder({ lines: [], config, intraState: true, express: true }).grandTotal).toBe(0);
  });
});
