/** Pure loyalty arithmetic (unit-tested). Money in paise, rates in basis points. */

/** Points earned on `amount` paise at `pointsPer100` points per ₹100, times a rule multiplier. */
export function pointsForAmount(amount: number, pointsPer100: number, multiplierBps = 10_000): number {
  if (amount <= 0 || pointsPer100 <= 0) return 0;
  return Math.floor((amount * pointsPer100 * multiplierBps) / (10_000 * 10_000));
}

/** The most points a customer can apply to an order of `orderAmount` paise. */
export function maxRedeemablePoints(input: {
  orderAmount: number;
  balance: number;
  pointValuePaise: number;
  maxRedeemBps: number;
  minRedeemPoints: number;
}): number {
  const cap = Math.floor((input.orderAmount * input.maxRedeemBps) / 10_000 / input.pointValuePaise);
  const max = Math.max(0, Math.min(input.balance, cap));
  return max < input.minRedeemPoints ? 0 : max;
}

/** Points to take back when `refunded` of `eligible` paise is refunded. */
export function pointsToReverse(pointsEarned: number, refunded: number, eligible: number): number {
  if (pointsEarned <= 0 || refunded <= 0 || eligible <= 0) return 0;
  return Math.min(pointsEarned, Math.floor((pointsEarned * refunded) / eligible));
}

/** Highest tier whose spend threshold is met. Tiers need not be sorted. */
export function tierForSpend<T extends { minSpend: number }>(tiers: T[], totalSpent: number): T | undefined {
  return [...tiers]
    .sort((a, b) => b.minSpend - a.minSpend)
    .find((tier) => tier.minSpend <= totalSpent);
}
