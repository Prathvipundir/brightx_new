import { audienceWhere, referralCodeFor } from './marketing.service.js';

describe('audienceWhere', () => {
  it('requires channel consent', () => {
    expect(audienceWhere({}, 'EMAIL')).toEqual({ AND: [{ status: 'ACTIVE' }, { newsletterOptIn: true }] });
    expect(audienceWhere({}, 'WHATSAPP').AND).toContainEqual({ whatsappOptIn: true, phone: { not: null } });
    expect(audienceWhere({}, 'PUSH').AND).toContainEqual({ pushSubscriptions: { some: {} } });
  });
  it('adds segment, order count and inactivity filters', () => {
    const now = new Date('2026-06-30T00:00:00Z');
    const where = audienceWhere({ segments: ['VIP'], minOrders: 2, inactiveDays: 30 }, 'SMS', now);
    expect(where.AND).toContainEqual({ segment: { in: ['VIP'] } });
    expect(where.AND).toContainEqual({ ordersCount: { gte: 2 } });
    expect(where.AND).toContainEqual({ orders: { none: { placedAt: { gte: new Date('2026-05-31T00:00:00Z') } } } });
  });
});

describe('referralCodeFor', () => {
  it('uses a name prefix and unambiguous characters', () => {
    expect(referralCodeFor('Ánanya Rao', Buffer.from([0, 1, 31, 32]))).toBe('ANANYAAB9A');
    expect(referralCodeFor('42', Buffer.from([8, 8, 8, 8]))).toBe('FRIENDJJJJ');
  });
});
