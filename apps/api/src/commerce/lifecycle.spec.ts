import { canTransition } from './orders/order-state.js';
import { refundableAmount } from './refunds/refunds.service.js';
import { canMoveReturn, returnLineAmount, returnWindowLeft } from './returns/returns.service.js';
import { canMoveShipment, deriveFulfilmentStatus } from './shipments/shipments.service.js';

describe('order lifecycle', () => {
  it('allows only defined transitions', () => {
    expect(canTransition('PENDING', 'CONFIRMED')).toBe(true);
    expect(canTransition('PENDING', 'SHIPPED')).toBe(false);
    expect(canTransition('SHIPPED', 'CANCELLED')).toBe(false);
    expect(canTransition('DELIVERED', 'RETURNED')).toBe(true);
    expect(canTransition('CANCELLED', 'CONFIRMED')).toBe(false);
  });
  it('moves shipments and returns forward only', () => {
    expect(canMoveShipment('LABEL_CREATED', 'PICKED_UP')).toBe(true);
    expect(canMoveShipment('DELIVERED', 'IN_TRANSIT')).toBe(false);
    expect(canMoveReturn('APPROVED', 'RECEIVED')).toBe(true);
    expect(canMoveReturn('REJECTED', 'APPROVED')).toBe(false);
  });
});

describe('deriveFulfilmentStatus', () => {
  const item = (quantity: number, shippedQuantity: number, returnedQuantity = 0) => ({ quantity, shippedQuantity, returnedQuantity });
  it('is null before anything ships', () => expect(deriveFulfilmentStatus([item(2, 0)], [])).toBeNull());
  it('tracks partial, shipped, out for delivery and delivered', () => {
    expect(deriveFulfilmentStatus([item(2, 1)], [{ status: 'IN_TRANSIT' }])).toBe('PARTIALLY_SHIPPED');
    expect(deriveFulfilmentStatus([item(2, 2)], [{ status: 'IN_TRANSIT' }])).toBe('SHIPPED');
    expect(deriveFulfilmentStatus([item(2, 2)], [{ status: 'DELIVERED' }, { status: 'OUT_FOR_DELIVERY' }])).toBe('OUT_FOR_DELIVERY');
    expect(deriveFulfilmentStatus([item(2, 2)], [{ status: 'DELIVERED' }, { status: 'DELIVERED' }, { status: 'CANCELLED' }])).toBe('DELIVERED');
  });
  it('marks an order returned when every parcel came back', () => {
    expect(deriveFulfilmentStatus([item(1, 1, 1)], [{ status: 'RTO' }])).toBe('RETURNED');
  });
});

describe('returns and refunds helpers', () => {
  it('prices returned units from the paid line total', () => {
    expect(returnLineAmount({ total: 299_700, quantity: 3 }, 1)).toBe(99_900);
  });
  it('counts days left in the return window', () => {
    const delivered = new Date('2026-06-01T10:00:00Z');
    expect(returnWindowLeft(delivered, 7, new Date('2026-06-03T10:00:00Z'))).toBe(5);
    expect(returnWindowLeft(delivered, 7, new Date('2026-06-10T10:00:00Z'))).toBeLessThan(0);
  });
  it('refunds only what was captured and not yet refunded', () => {
    expect(
      refundableAmount([
        { status: 'CAPTURED', amount: 100_000, refundedAmount: 20_000 },
        { status: 'FAILED', amount: 100_000, refundedAmount: 0 },
        { status: 'REFUNDED', amount: 5_000, refundedAmount: 5_000 },
      ]),
    ).toBe(80_000);
  });
});
