import { randomBytes } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma } from '@brightxstain/database';
import { PricingService } from '../../catalog/pricing/pricing.service.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { StockService } from '../../inventory/stock.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { type PricingConfig, priceOrder, type PricingLine, type PricingResult } from '../pricing-engine.js';

type Tx = Prisma.TransactionClient;

const LINE_INCLUDE = {
  variant: {
    include: {
      product: {
        include: {
          brand: { select: { id: true, name: true, slug: true } },
          category: { select: { id: true, name: true, slug: true } },
          gstRate: { select: { rateBps: true } },
          images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } },
        },
      },
    },
  },
} satisfies Prisma.CartItemInclude;

export interface ResolvedLine {
  id: string;
  variantId: string;
  quantity: number;
  unitPrice: number;
  listPrice: number;
  mrp: number;
  available: number;
  gstRateBps: number;
  categoryId: string;
  brandId: string;
  sku: string;
  title: string;
  colour: string | null;
  size: string | null;
  hsnCode: string | null;
  weightGrams: number;
  product: { id: string; slug: string; name: string; brand: string; brandSlug: string; image: string | null };
  /** Why the line cannot be bought right now. */
  issue: string | null;
}

export interface CartContext {
  user?: AuthUser;
  guestToken?: string;
}

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly stock: StockService,
    private readonly coupons: CouponsService,
    private readonly settings: SettingsService,
  ) {}

  /* ----------------------------- Cart lookup ---------------------------- */

  async find(ctx: CartContext) {
    if (ctx.user?.customerId) {
      return this.prisma.cart.findUnique({ where: { customerId: ctx.user.customerId } });
    }
    if (ctx.guestToken) return this.prisma.cart.findUnique({ where: { guestToken: ctx.guestToken } });
    return null;
  }

  async findOrCreate(ctx: CartContext) {
    const existing = await this.find(ctx);
    if (existing) return existing;
    if (ctx.user && ctx.user.kind !== 'CUSTOMER') throw new ForbiddenException('Staff accounts cannot shop');
    if (ctx.user?.customerId) {
      return this.prisma.cart.upsert({
        where: { customerId: ctx.user.customerId },
        update: {},
        create: { customerId: ctx.user.customerId },
      });
    }
    return this.prisma.cart.create({ data: { guestToken: randomBytes(24).toString('base64url') } });
  }

  /* ------------------------------- Views -------------------------------- */

  async view(ctx: CartContext) {
    const cart = await this.find(ctx);
    if (!cart) return this.emptyView();
    return this.viewOf(cart.id);
  }

  async viewOf(cartId: string) {
    const cart = await this.prisma.cart.findUniqueOrThrow({ where: { id: cartId } });
    const lines = await this.resolveLines(cartId);
    const config = await this.pricingConfig();
    const purchasable = lines.filter((line) => !line.issue);
    const coupon = await this.coupons.resolve(cart.couponCode, {
      customerId: cart.customerId,
      lines: purchasable.map((l) => ({ categoryId: l.categoryId, brandId: l.brandId, gross: l.unitPrice * l.quantity })),
    });
    const totals = priceOrder({
      lines: purchasable.map(toPricingLine),
      coupon: coupon.effect,
      config,
      giftWrap: cart.giftWrap,
      intraState: true,
    });
    return {
      id: cart.id,
      guestToken: cart.guestToken,
      items: lines.map((line) => ({ ...line, lineTotal: line.unitPrice * line.quantity })),
      couponCode: cart.couponCode,
      coupon: {
        code: cart.couponCode ?? coupon.effect?.code ?? null,
        valid: coupon.valid,
        automatic: coupon.automatic,
        message: coupon.message,
      },
      giftWrap: cart.giftWrap,
      totals: omitLines(totals),
      hasIssues: lines.some((line) => line.issue),
    };
  }

  emptyView() {
    return {
      id: null,
      guestToken: null,
      items: [],
      couponCode: null,
      coupon: { code: null, valid: true, automatic: false, message: null },
      giftWrap: false,
      totals: null,
      hasIssues: false,
    };
  }

  /* ------------------------------ Mutations ----------------------------- */

  async addItem(ctx: CartContext, variantId: string, quantity: number) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { product: { select: { status: true, name: true } } },
    });
    if (!variant || variant.status !== 'ACTIVE' || variant.product.status !== 'ACTIVE') {
      throw new NotFoundException('This item is no longer available');
    }
    const cart = await this.findOrCreate(ctx);
    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_variantId: { cartId: cart.id, variantId } },
    });
    const desired = (existing?.quantity ?? 0) + quantity;
    const allowed = await this.allowedQuantity(variantId, desired, variant.product.name);
    await this.prisma.cartItem.upsert({
      where: { cartId_variantId: { cartId: cart.id, variantId } },
      update: { quantity: allowed },
      create: { cartId: cart.id, variantId, quantity: allowed },
    });
    await this.touch(cart.id);
    return this.viewOf(cart.id);
  }

  async updateItem(ctx: CartContext, itemId: string, quantity: number) {
    const cart = await this.requireCart(ctx);
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cartId: cart.id },
      include: { variant: { include: { product: { select: { name: true } } } } },
    });
    if (!item) throw new NotFoundException('Item not in your bag');
    if (quantity === 0) {
      await this.prisma.cartItem.delete({ where: { id: itemId } });
    } else {
      const allowed = await this.allowedQuantity(item.variantId, quantity, item.variant.product.name);
      await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity: allowed } });
    }
    await this.touch(cart.id);
    return this.viewOf(cart.id);
  }

  async removeItem(ctx: CartContext, itemId: string) {
    const cart = await this.requireCart(ctx);
    await this.prisma.cartItem.deleteMany({ where: { id: itemId, cartId: cart.id } });
    await this.touch(cart.id);
    return this.viewOf(cart.id);
  }

  async clear(ctx: CartContext) {
    const cart = await this.find(ctx);
    if (!cart) return this.emptyView();
    await this.prisma.$transaction([
      this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } }),
      this.prisma.cart.update({ where: { id: cart.id }, data: { couponCode: null, giftWrap: false } }),
    ]);
    return this.viewOf(cart.id);
  }

  async applyCoupon(ctx: CartContext, code: string) {
    const cart = await this.requireCart(ctx);
    const lines = (await this.resolveLines(cart.id)).filter((line) => !line.issue);
    const result = await this.coupons.resolve(code, {
      customerId: cart.customerId,
      lines: lines.map((l) => ({ categoryId: l.categoryId, brandId: l.brandId, gross: l.unitPrice * l.quantity })),
    });
    if (!result.valid) throw new UnprocessableEntityException(result.message ?? 'This code is not valid');
    await this.prisma.cart.update({ where: { id: cart.id }, data: { couponCode: code.trim().toUpperCase() } });
    return this.viewOf(cart.id);
  }

  async removeCoupon(ctx: CartContext) {
    const cart = await this.requireCart(ctx);
    await this.prisma.cart.update({ where: { id: cart.id }, data: { couponCode: null } });
    return this.viewOf(cart.id);
  }

  async setGiftWrap(ctx: CartContext, giftWrap: boolean) {
    const cart = await this.requireCart(ctx);
    await this.prisma.cart.update({ where: { id: cart.id }, data: { giftWrap } });
    return this.viewOf(cart.id);
  }

  /** Moves a guest cart's items into the signed-in customer's cart. */
  async merge(user: AuthUser, guestToken: string) {
    const guest = await this.prisma.cart.findUnique({ where: { guestToken }, include: { items: true } });
    const target = await this.findOrCreate({ user });
    if (!guest || guest.id === target.id) return this.viewOf(target.id);
    const { maxQuantityPerItem } = await this.settings.get('checkout');
    await this.prisma.$transaction(async (tx) => {
      for (const item of guest.items) {
        const existing = await tx.cartItem.findUnique({
          where: { cartId_variantId: { cartId: target.id, variantId: item.variantId } },
        });
        const quantity = Math.min(maxQuantityPerItem, (existing?.quantity ?? 0) + item.quantity);
        await tx.cartItem.upsert({
          where: { cartId_variantId: { cartId: target.id, variantId: item.variantId } },
          update: { quantity },
          create: { cartId: target.id, variantId: item.variantId, quantity },
        });
      }
      await tx.cart.update({
        where: { id: target.id },
        data: { couponCode: target.couponCode ?? guest.couponCode, giftWrap: target.giftWrap || guest.giftWrap },
      });
      await tx.cart.delete({ where: { id: guest.id } });
    });
    return this.viewOf(target.id);
  }

  /* ------------------------------ Internals ----------------------------- */

  /** Cart lines with current price, stock, tax rate and any reason they can't be bought. */
  async resolveLines(cartId: string, tx: Tx = this.prisma): Promise<ResolvedLine[]> {
    const items = await tx.cartItem.findMany({
      where: { cartId },
      include: LINE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    const defaultRate = await tx.gstRate.findFirst({ where: { isDefault: true }, select: { rateBps: true } });
    const variants = items.map((item) => item.variant);
    // Sequential: queries on one transaction connection must not overlap.
    const prices = await this.pricing.effectivePrices(variants, tx);
    const available = await this.stock.availability(variants.map((v) => v.id), tx);
    return items.map((item) => {
      const { variant } = item;
      const { product } = variant;
      const price = prices.get(variant.id)!;
      const stock = Math.max(0, available.get(variant.id) ?? 0);
      let issue: string | null = null;
      if (product.status !== 'ACTIVE' || variant.status !== 'ACTIVE') issue = 'No longer available';
      else if (stock === 0) issue = 'Out of stock';
      else if (stock < item.quantity) issue = `Only ${stock} left`;
      return {
        id: item.id,
        variantId: variant.id,
        quantity: item.quantity,
        unitPrice: price.price,
        listPrice: price.listPrice,
        mrp: variant.mrp,
        available: stock,
        gstRateBps: product.gstRate?.rateBps ?? defaultRate?.rateBps ?? 1800,
        categoryId: product.categoryId,
        brandId: product.brandId,
        sku: variant.sku,
        title: variant.title,
        colour: variant.colour,
        size: variant.size,
        hsnCode: product.hsnCode,
        weightGrams: variant.weightGrams ?? product.weightGrams,
        product: {
          id: product.id,
          slug: product.slug,
          name: product.name,
          brand: product.brand.name,
          brandSlug: product.brand.slug,
          image: product.images[0]?.url ?? null,
        },
        issue,
      };
    });
  }

  async pricingConfig(): Promise<PricingConfig> {
    const [checkout, tax, loyalty] = await Promise.all([
      this.settings.get('checkout'),
      this.settings.get('tax'),
      this.settings.get('loyalty'),
    ]);
    return {
      freeShippingThreshold: checkout.freeShippingThreshold,
      flatShippingRate: checkout.flatShippingRate,
      expressShippingFee: checkout.expressShippingFee,
      codFee: checkout.codFee,
      giftWrapFee: checkout.giftWrapFee,
      pricesIncludeTax: tax.pricesIncludeTax,
      pointValuePaise: loyalty.pointValuePaise,
    };
  }

  private async requireCart(ctx: CartContext) {
    const cart = await this.find(ctx);
    if (!cart) throw new NotFoundException('Your bag is empty');
    return cart;
  }

  private async allowedQuantity(variantId: string, desired: number, name: string): Promise<number> {
    const { maxQuantityPerItem } = await this.settings.get('checkout');
    const available = (await this.stock.availability([variantId])).get(variantId) ?? 0;
    if (available <= 0) throw new UnprocessableEntityException(`${name} is out of stock`);
    return Math.max(1, Math.min(desired, maxQuantityPerItem, available));
  }

  private touch(cartId: string) {
    // A changed bag restarts the abandoned-cart reminder sequence.
    return this.prisma.cart.update({ where: { id: cartId }, data: { activityAt: new Date(), reminderCount: 0 } });
  }
}

export function toPricingLine(line: ResolvedLine): PricingLine {
  return {
    key: line.variantId,
    unitPrice: line.unitPrice,
    mrp: line.mrp,
    quantity: line.quantity,
    gstRateBps: line.gstRateBps,
    categoryId: line.categoryId,
    brandId: line.brandId,
  };
}

export function omitLines(result: PricingResult) {
  const { lines: _lines, ...totals } = result;
  return totals;
}
