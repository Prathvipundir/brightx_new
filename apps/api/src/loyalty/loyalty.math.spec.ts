import { maxRedeemablePoints, pointsForAmount, pointsToReverse, tierForSpend } from './loyalty.math.js';

describe('loyalty math', () => {
  it('earns points per ₹100 with multipliers, rounding down', () => {
    expect(pointsForAmount(250_000, 5)).toBe(125);
    expect(pointsForAmount(250_000, 5, 15_000)).toBe(187);
    expect(pointsForAmount(0, 5)).toBe(0);
  });
  it('caps redemption by balance and order share, honouring the minimum', () => {
    const input = { orderAmount: 100_000, balance: 10_000, pointValuePaise: 25, maxRedeemBps: 2_000, minRedeemPoints: 100 };
    expect(maxRedeemablePoints(input)).toBe(800);
    expect(maxRedeemablePoints({ ...input, balance: 300 })).toBe(300);
    expect(maxRedeemablePoints({ ...input, balance: 50 })).toBe(0);
  });
  it('reverses points in proportion to the refund, never more than earned', () => {
    expect(pointsToReverse(100, 50_000, 100_000)).toBe(50);
    expect(pointsToReverse(100, 200_000, 100_000)).toBe(100);
    expect(pointsToReverse(0, 1, 1)).toBe(0);
  });
  it('picks the highest tier reached', () => {
    const tiers = [{ name: 'Gold', minSpend: 5_000_00 }, { name: 'Base', minSpend: 0 }, { name: 'Silver', minSpend: 1_000_00 }];
    expect(tierForSpend(tiers, 2_000_00)?.name).toBe('Silver');
    expect(tierForSpend(tiers, 9_000_00)?.name).toBe('Gold');
  });
});
