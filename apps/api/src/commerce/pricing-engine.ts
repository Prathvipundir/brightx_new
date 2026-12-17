/**
 * Order pricing engine (pure, unit-tested). Used by the cart, checkout quotes
 * and order placement so customers always see the totals they will be charged.
 *
 * Money in paise, rates in basis points.
 * Order of operations:
 *   1. subtotal = Σ unitPrice × quantity
 *   2. coupon discount on eligible lines (percent capped by maxDiscount, or fixed)
 *   3. points discount (already capped by the caller) on what remains
 *   4. discounts allocated to lines pro rata; GST computed per line on what is paid
 *   5. shipping (free over the threshold or with a free-shipping coupon) + express,
 *      COD and gift-wrap fees
 */
import { splitGst } from '../catalog/gst/gst.math.js';

export interface PricingLine {
  key: string;
  unitPrice: number;
  mrp: number;
  quantity: number;
  gstRateBps: number;
  categoryId: string;
  brandId: string;
}

export interface CouponEffect {
  code: string;
  type: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
  value: number;
  maxDiscount: number;
  scope: 'ALL' | 'CATEGORIES' | 'BRANDS';
  categoryIds: string[];
  brandIds: string[];
}

export interface PricingConfig {
  freeShippingThreshold: number;
  flatShippingRate: number;
  expressShippingFee: number;
  codFee: number;
  giftWrapFee: number;
  pricesIncludeTax: boolean;
  pointValuePaise: number;
}

export interface PricingInput {
  lines: PricingLine[];
  coupon?: CouponEffect | null;
  config: PricingConfig;
  paymentMethod?: string | null;
  express?: boolean;
  giftWrap?: boolean;
  pointsToRedeem?: number;
  /** Supplier and place of supply in the same state → CGST+SGST, else IGST. */
  intraState: boolean;
}

export interface PricedLine {
  key: string;
  gross: number;
  discount: number;
  total: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
}

export interface PricingResult {
  lines: PricedLine[];
  itemCount: number;
  subtotal: number;
  mrpTotal: number;
  couponCode: string | null;
  couponDiscount: number;
  pointsRedeemed: number;
  pointsDiscount: number;
  discountTotal: number;
  freeShipping: boolean;
  amountToFreeShipping: number;
  shipping: number;
  codFee: number;
  giftWrap: number;
  taxTotal: number;
  grandTotal: number;
  /** Savings against MRP, including discounts. */
  savings: number;
}

export function isEligible(line: Pick<PricingLine, 'categoryId' | 'brandId'>, coupon: CouponEffect): boolean {
  if (coupon.scope === 'CATEGORIES') return coupon.categoryIds.includes(line.categoryId);
  if (coupon.scope === 'BRANDS') return coupon.brandIds.includes(line.brandId);
  return true;
}

/** Splits `amount` across `weights` proportionally; rounding remainder goes to the largest weight. */
export function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (amount <= 0 || total <= 0) return weights.map(() => 0);
  const shares = weights.map((w) => Math.floor((amount * w) / total));
  const remainder = amount - shares.reduce((sum, s) => sum + s, 0);
  const largest = weights.indexOf(Math.max(...weights));
  shares[largest] = (shares[largest] ?? 0) + remainder;
  return shares;
}

export function couponDiscount(coupon: CouponEffect | null | undefined, eligibleSubtotal: number): number {
  if (!coupon || eligibleSubtotal <= 0) return 0;
  if (coupon.type === 'PERCENT') {
    const raw = Math.floor((eligibleSubtotal * coupon.value) / 10_000);
    return coupon.maxDiscount > 0 ? Math.min(raw, coupon.maxDiscount) : raw;
  }
  if (coupon.type === 'FIXED') return Math.min(coupon.value, eligibleSubtotal);
  return 0;
}

export function priceOrder(input: PricingInput): PricingResult {
  const { lines, config } = input;
  const coupon = input.coupon ?? null;
  const gross = lines.map((line) => line.unitPrice * line.quantity);
  const subtotal = gross.reduce((sum, value) => sum + value, 0);
  const mrpTotal = lines.reduce((sum, line) => sum + line.mrp * line.quantity, 0);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  // 2. Coupon.
  const eligibleWeights = lines.map((line, i) => (coupon && isEligible(line, coupon) ? gross[i]! : 0));
  const eligibleSubtotal = eligibleWeights.reduce((sum, value) => sum + value, 0);
  const couponOff = couponDiscount(coupon, eligibleSubtotal);
  const couponShares = allocate(couponOff, eligibleWeights);

  // 3. Points on what is left of the goods value.
  const afterCoupon = gross.map((value, i) => value - couponShares[i]!);
  const remainingGoods = afterCoupon.reduce((sum, value) => sum + value, 0);
  const requestedPoints = Math.max(0, Math.floor(input.pointsToRedeem ?? 0));
  const pointsRedeemed = Math.min(requestedPoints, Math.floor(remainingGoods / config.pointValuePaise));
  const pointsOff = pointsRedeemed * config.pointValuePaise;
  const pointShares = allocate(pointsOff, afterCoupon);

  // 4. Lines and GST.
  const priced: PricedLine[] = lines.map((line, i) => {
    const discount = couponShares[i]! + pointShares[i]!;
    const total = gross[i]! - discount;
    const gst = splitGst({
      amount: total,
      rateBps: line.gstRateBps,
      inclusive: config.pricesIncludeTax,
      intraState: input.intraState,
    });
    return {
      key: line.key,
      gross: gross[i]!,
      discount,
      total,
      taxable: gst.taxable,
      tax: gst.tax,
      cgst: gst.cgst,
      sgst: gst.sgst,
      igst: gst.igst,
    };
  });
  const taxTotal = priced.reduce((sum, line) => sum + line.tax, 0);

  // 5. Charges.
  const hasItems = subtotal > 0;
  const freeShipping = hasItems && (subtotal >= config.freeShippingThreshold || coupon?.type === 'FREE_SHIPPING');
  const shipping = hasItems
    ? (freeShipping ? 0 : config.flatShippingRate) + (input.express ? config.expressShippingFee : 0)
    : 0;
  const codFee = hasItems && input.paymentMethod === 'COD' ? config.codFee : 0;
  const giftWrap = hasItems && input.giftWrap ? config.giftWrapFee : 0;

  const discountTotal = couponOff + pointsOff;
  const goods = subtotal - discountTotal + (config.pricesIncludeTax ? 0 : taxTotal);
  const grandTotal = Math.max(0, goods + shipping + codFee + giftWrap);

  return {
    lines: priced,
    itemCount,
    subtotal,
    mrpTotal,
    couponCode: coupon && (couponOff > 0 || coupon.type === 'FREE_SHIPPING') ? coupon.code : null,
    couponDiscount: couponOff,
    pointsRedeemed,
    pointsDiscount: pointsOff,
    discountTotal,
    freeShipping,
    amountToFreeShipping: Math.max(0, config.freeShippingThreshold - subtotal),
    shipping,
    codFee,
    giftWrap,
    taxTotal,
    grandTotal,
    savings: Math.max(0, mrpTotal - subtotal) + discountTotal,
  };
}
