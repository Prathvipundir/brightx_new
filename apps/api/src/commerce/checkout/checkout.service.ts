import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, type Address } from '@brightxstain/database';
import { isIntraState } from '../../catalog/gst/gst.math.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { StockService } from '../../inventory/stock.service.js';
import { maxRedeemablePoints } from '../../loyalty/loyalty.math.js';
import { LoyaltyService } from '../../loyalty/loyalty.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CartService, omitLines, type ResolvedLine, toPricingLine } from '../cart/cart.service.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { nextOrderNumber } from '../numbering.js';
import { addOrderEvent } from '../orders/order-events.js';
import { PaymentsService } from '../payments/payments.service.js';
import { priceOrder, type PricingResult } from '../pricing-engine.js';
import type { CheckoutPaymentMethod, PlaceOrderDto, QuoteDto } from './checkout.dto.js';

type Tx = Prisma.TransactionClient;

export interface Serviceability {
  pincode: string;
  serviceable: boolean;
  codAvailable: boolean;
  expressAvailable: boolean;
  estimatedDays: number;
  expressDays: number;
  message: string | null;
}

/** Pincode serviceability from the shipping settings (pure). */
export function serviceabilityFor(
  pincode: string,
  rules: { blockedPincodePrefixes: string[]; metroPincodePrefixes: string[]; metroDeliveryDays: number; standardDeliveryDays: number; expressDeliveryDays: number },
): Serviceability {
  const blocked = rules.blockedPincodePrefixes.some((prefix) => pincode.startsWith(prefix));
  const metro = rules.metroPincodePrefixes.some((prefix) => pincode.startsWith(prefix));
  return {
    pincode,
    serviceable: !blocked,
    codAvailable: !blocked,
    expressAvailable: !blocked && metro,
    estimatedDays: metro ? rules.metroDeliveryDays : rules.standardDeliveryDays,
    expressDays: rules.expressDeliveryDays,
    message: blocked ? 'We do not deliver to this pincode yet' : null,
  };
}

export const addressSnapshot = (address: Address) => ({
  name: address.name,
  phone: address.phone,
  line1: address.line1,
  line2: address.line2,
  city: address.city,
  state: address.state,
  pincode: address.pincode,
  country: address.country,
});

@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly coupons: CouponsService,
    private readonly stock: StockService,
    private readonly loyalty: LoyaltyService,
    private readonly payments: PaymentsService,
    private readonly settings: SettingsService,
    private readonly events: DomainEvents,
  ) {}

  async serviceability(pincode: string): Promise<Serviceability> {
    return serviceabilityFor(pincode, await this.settings.get('shipping'));
  }

  /** Exactly what the customer will be charged for the current bag and choices. */
  async quote(user: AuthUser, input: QuoteDto) {
    const customerId = this.customerId(user);
    const address = input.addressId ? await this.address(customerId, input.addressId) : null;
    const cart = await this.prisma.cart.findUnique({ where: { customerId } });
    if (!cart) throw new UnprocessableEntityException('Your bag is empty');
    const computed = await this.compute(this.prisma, { cartId: cart.id, customerId, couponCode: cart.couponCode, giftWrap: cart.giftWrap, address, ...input });
    return {
      ...omitLines(computed.totals),
      lines: computed.lines.map((line) => ({
        variantId: line.variantId,
        title: line.product.name,
        variantTitle: line.title,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        issue: line.issue,
      })),
      coupon: computed.coupon,
      points: computed.points,
      serviceability: computed.serviceability,
      paymentMethods: computed.paymentMethods,
      issues: computed.issues,
      canPlaceOrder: computed.issues.length === 0,
    };
  }

  /**
   * Places the order in one transaction: re-prices the bag, snapshots items with
   * their GST split, reserves stock (row locks), redeems the coupon and points,
   * records the COD payment and clears the bag. Idempotent per Idempotency-Key:
   * a retried request returns the order created by the first one.
   * Online payment is started after commit (network calls stay out of the transaction).
   */
  async placeOrder(user: AuthUser, input: PlaceOrderDto, idempotencyKey: string) {
    const customerId = this.customerId(user);
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(idempotencyKey)) {
      throw new BadRequestException('Idempotency-Key header must be 8-80 characters (letters, digits, - or _)');
    }
    const existing = await this.prisma.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } });
    if (existing) return this.placedResponse(existing.id, true);

    const { orderPrefix } = await this.settings.get('store');
    let orderId: string;
    try {
      orderId = await this.prisma.$transaction(
        async (tx) => {
          // Serialise checkouts of the same customer (double clicks, two tabs).
          await tx.$queryRaw`SELECT id FROM customers WHERE id = ${customerId}::uuid FOR UPDATE`;
          const again = await tx.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } });
          if (again) return again.id;

          const cart = await tx.cart.findUnique({ where: { customerId } });
          if (!cart) throw new UnprocessableEntityException('Your bag is empty');
          const shipping = await this.address(customerId, input.addressId, tx);
          const billing = input.billingAddressId ? await this.address(customerId, input.billingAddressId, tx) : shipping;
          const computed = await this.compute(tx, {
            cartId: cart.id,
            customerId,
            couponCode: cart.couponCode,
            giftWrap: cart.giftWrap,
            address: shipping,
            ...input,
          });
          if (computed.issues.length) throw new UnprocessableEntityException(computed.issues.join('. '));
          const { totals, lines } = computed;
          if (input.expectedTotal !== undefined && input.expectedTotal !== totals.grandTotal) {
            throw new ConflictException('Prices in your bag have changed. Please review your order before paying.');
          }

          const customer = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
          const isCod = input.paymentMethod === 'COD';
          const number = await nextOrderNumber(tx, orderPrefix);
          const order = await tx.order.create({
            data: {
              number,
              customerId,
              email: customer.email,
              phone: customer.phone ?? shipping.phone,
              status: isCod ? 'CONFIRMED' : 'PENDING',
              paymentStatus: 'PENDING',
              paymentMethod: input.paymentMethod,
              subtotal: totals.subtotal,
              discountTotal: totals.discountTotal,
              shippingTotal: totals.shipping,
              codFee: totals.codFee,
              giftWrapFee: totals.giftWrap,
              taxTotal: totals.taxTotal,
              pointsRedeemed: totals.pointsRedeemed,
              pointsDiscount: totals.pointsDiscount,
              grandTotal: totals.grandTotal,
              couponId: totals.couponCode ? computed.couponId : null,
              couponCode: totals.couponCode,
              shippingAddress: addressSnapshot(shipping),
              billingAddress: addressSnapshot(billing),
              placeOfSupply: shipping.state,
              giftWrap: cart.giftWrap,
              expressShipping: Boolean(input.express),
              customerNote: input.note?.trim() || null,
              idempotencyKey,
            },
          });

          const reserveLines = [];
          for (const [i, line] of lines.entries()) {
            const priced = totals.lines[i]!;
            const item = await tx.orderItem.create({
              data: {
                orderId: order.id,
                variantId: line.variantId,
                productId: line.product.id,
                productName: line.product.name,
                brandName: line.product.brand,
                variantTitle: line.title,
                sku: line.sku,
                imageUrl: line.product.image,
                hsnCode: line.hsnCode,
                unitPrice: line.unitPrice,
                mrp: line.mrp,
                quantity: line.quantity,
                discount: priced.discount,
                taxableAmount: priced.taxable,
                gstRateBps: line.gstRateBps,
                cgst: priced.cgst,
                sgst: priced.sgst,
                igst: priced.igst,
                total: priced.total,
              },
            });
            reserveLines.push({ orderItemId: item.id, variantId: line.variantId, quantity: line.quantity, label: `${line.product.name} (${line.title})` });
          }
          await this.stock.reserve(tx, order.id, number, reserveLines);

          if (totals.couponCode && computed.couponId) {
            await this.coupons.redeem(tx, { couponId: computed.couponId, customerId, orderId: order.id, discount: totals.couponDiscount });
          }
          if (totals.pointsRedeemed > 0) {
            await this.loyalty.post(tx, {
              customerId,
              type: 'REDEEM',
              points: -totals.pointsRedeemed,
              reason: `Redeemed on order ${number}`,
              orderId: order.id,
            });
          }
          if (isCod) await this.payments.createCod(tx, order.id, totals.grandTotal);

          await tx.customer.update({ where: { id: customerId }, data: { ordersCount: { increment: 1 } } });
          await addOrderEvent(tx, order.id, {
            status: order.status,
            label: isCod ? 'Order placed (cash on delivery)' : 'Order placed, awaiting payment',
            actorName: 'Customer',
          });
          if (isCod) await addOrderEvent(tx, order.id, { status: 'CONFIRMED', label: 'Order confirmed' });
          await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
          await tx.cart.update({ where: { id: cart.id }, data: { couponCode: null, giftWrap: false } });
          return order.id;
        },
        { timeout: 20_000, maxWait: 10_000 },
      );
    } catch (error) {
      // A concurrent request with the same key won the race.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.prisma.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } });
        if (winner) return this.placedResponse(winner.id, true);
      }
      throw error;
    }

    const order = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { select: { variantId: true } } } });
    void this.stock.alertLowStock(order.items.map((i) => i.variantId).filter((id): id is string => Boolean(id)));
    if (order.paymentMethod === 'COD') {
      this.events.emit('order.confirmed', { orderId: order.id });
      void this.payments.sendConfirmation(order.id);
    }
    return this.placedResponse(order.id, false);
  }

  private async placedResponse(orderId: string, replayed: boolean) {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { id: true, number: true, status: true, paymentStatus: true, paymentMethod: true, grandTotal: true, placedAt: true },
    });
    let payment = null;
    let paymentError: string | null = null;
    if (order.paymentMethod !== 'COD' && order.status === 'PENDING') {
      try {
        payment = await this.payments.startAttempt(order.id);
      } catch (error) {
        // The order exists and stock is held: the customer can retry payment from the order page.
        paymentError = (error as Error).message;
        this.logger.warn({ order: order.number, err: error }, 'Payment could not be started');
      }
    }
    return { order, payment, paymentError, replayed };
  }

  /* ------------------------------ Internals ----------------------------- */

  private async compute(
    tx: Tx,
    input: {
      cartId: string;
      customerId: string;
      couponCode: string | null;
      giftWrap: boolean;
      address: Address | null;
      paymentMethod?: CheckoutPaymentMethod;
      express?: boolean;
      pointsToRedeem?: number;
    },
  ) {
    const [checkout, store, shippingRules, loyaltyRules, config, customer] = await Promise.all([
      this.settings.get('checkout'),
      this.settings.get('store'),
      this.settings.get('shipping'),
      this.settings.get('loyalty'),
      this.cart.pricingConfig(),
      tx.customer.findUniqueOrThrow({ where: { id: input.customerId }, select: { pointsBalance: true, status: true } }),
    ]);
    const issues: string[] = [];
    if (customer.status !== 'ACTIVE') issues.push('This account cannot place orders. Please contact support.');

    const lines: ResolvedLine[] = await this.cart.resolveLines(input.cartId, tx);
    if (!lines.length) issues.push('Your bag is empty');
    for (const line of lines) if (line.issue) issues.push(`${line.product.name} (${line.title}): ${line.issue}`);
    const purchasable = lines.filter((line) => !line.issue);

    const coupon = await this.coupons.resolve(
      input.couponCode,
      { customerId: input.customerId, lines: purchasable.map((l) => ({ categoryId: l.categoryId, brandId: l.brandId, gross: l.unitPrice * l.quantity })) },
      tx,
    );
    if (input.couponCode && !coupon.valid) issues.push(coupon.message ?? 'The coupon in your bag can no longer be used');

    const serviceability = input.address ? serviceabilityFor(input.address.pincode, shippingRules) : null;
    if (serviceability && !serviceability.serviceable) issues.push(serviceability.message!);
    if (input.express && serviceability && !serviceability.expressAvailable) issues.push('Express delivery is not available for this pincode');

    const intraState = input.address ? isIntraState(store.state, input.address.state) : true;
    const base = { lines: purchasable.map(toPricingLine), coupon: coupon.effect, config, paymentMethod: input.paymentMethod, express: input.express, giftWrap: input.giftWrap, intraState };
    // Points are capped as a share of the order after the coupon.
    const preview = priceOrder(base);
    const maxPoints = maxRedeemablePoints({
      orderAmount: preview.subtotal - preview.couponDiscount,
      balance: customer.pointsBalance,
      pointValuePaise: loyaltyRules.pointValuePaise,
      maxRedeemBps: loyaltyRules.maxRedeemBps,
      minRedeemPoints: loyaltyRules.minRedeemPoints,
    });
    const requested = input.pointsToRedeem ?? 0;
    if (requested > maxPoints) {
      issues.push(maxPoints > 0 ? `You can redeem at most ${maxPoints} points on this order` : 'Points cannot be redeemed on this order');
    }
    const totals: PricingResult = priceOrder({ ...base, pointsToRedeem: Math.min(requested, maxPoints) });

    const codAllowed = checkout.codEnabled && (serviceability?.codAvailable ?? true) && totals.grandTotal <= checkout.codLimit;
    if (input.paymentMethod === 'COD' && !codAllowed) {
      issues.push(checkout.codEnabled ? 'Cash on delivery is not available for this order' : 'Cash on delivery is currently unavailable');
    }
    if (totals.subtotal < checkout.minOrderValue) issues.push('Your bag is below the minimum order value');

    return {
      lines: purchasable,
      totals,
      couponId: coupon.couponId,
      coupon: { code: coupon.effect?.code ?? null, automatic: coupon.automatic, message: coupon.message },
      points: { balance: customer.pointsBalance, maxRedeemable: maxPoints, pointValuePaise: loyaltyRules.pointValuePaise },
      serviceability,
      paymentMethods: [
        { method: 'UPI', available: true },
        { method: 'CARD', available: true },
        { method: 'NETBANKING', available: true },
        { method: 'WALLET', available: true },
        { method: 'COD', available: codAllowed, fee: config.codFee },
      ],
      issues: [...new Set(issues)],
    };
  }

  private async address(customerId: string, addressId: string, tx: Tx = this.prisma): Promise<Address> {
    const address = await tx.address.findFirst({ where: { id: addressId, customerId } });
    if (!address) throw new NotFoundException('Address not found');
    return address;
  }

  private customerId(user: AuthUser): string {
    if (!user.customerId) throw new ForbiddenException('Only customers can check out');
    return user.customerId;
  }
}
