import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import { ApiHeader, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { Response } from 'express';
import { StorefrontService } from '../../catalog/storefront/storefront.service.js';
import { CurrentUser, CustomerOnly, OptionalAuth } from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { type CartContext, CartService } from './cart.service.js';

export class AddCartItemDto {
  @IsUUID()
  variantId!: string;

  @IsInt()
  @Min(1)
  @Max(100)
  quantity: number = 1;
}

export class UpdateCartItemDto {
  /** 0 removes the item. Capped at stock and the per-item maximum. */
  @IsInt()
  @Min(0)
  @Max(100)
  quantity!: number;
}

export class ApplyCouponDto {
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  code!: string;
}

export class GiftWrapDto {
  @IsBoolean()
  giftWrap!: boolean;
}

export class MergeCartDto {
  @IsString()
  @MinLength(10)
  @MaxLength(64)
  guestToken!: string;
}

export class WishlistItemDto {
  @IsUUID()
  productId!: string;
}

const CART_TOKEN = 'x-cart-token';

@ApiTags('Cart')
@OptionalAuth()
@ApiHeader({ name: CART_TOKEN, required: false, description: 'Guest cart token returned by the first cart call' })
@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  @ApiOperation({ summary: 'The current cart with live prices, stock issues and totals (paise)' })
  async get(@CurrentUser() user: AuthUser | undefined, @Headers(CART_TOKEN) token: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.cart.view(this.ctx(user, token)));
  }

  @Post('items')
  @ApiOperation({ summary: 'Add a variant (creates a guest cart and returns its token when needed)' })
  async add(
    @CurrentUser() user: AuthUser | undefined,
    @Headers(CART_TOKEN) token: string | undefined,
    @Body() dto: AddCartItemDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.cart.addItem(this.ctx(user, token), dto.variantId, dto.quantity));
  }

  @Patch('items/:id')
  @ApiOperation({ summary: 'Change quantity (0 removes)' })
  async update(
    @CurrentUser() user: AuthUser | undefined,
    @Headers(CART_TOKEN) token: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCartItemDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.cart.updateItem(this.ctx(user, token), id, dto.quantity));
  }

  @Delete('items/:id')
  @ApiOperation({ summary: 'Remove an item' })
  async remove(
    @CurrentUser() user: AuthUser | undefined,
    @Headers(CART_TOKEN) token: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.cart.removeItem(this.ctx(user, token), id));
  }

  @Delete()
  @ApiOperation({ summary: 'Empty the cart' })
  async clear(@CurrentUser() user: AuthUser | undefined, @Headers(CART_TOKEN) token: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.cart.clear(this.ctx(user, token)));
  }

  @Put('coupon')
  @ApiOperation({ summary: 'Apply a coupon code (422 with the reason when it cannot be used)' })
  async applyCoupon(
    @CurrentUser() user: AuthUser | undefined,
    @Headers(CART_TOKEN) token: string | undefined,
    @Body() dto: ApplyCouponDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.cart.applyCoupon(this.ctx(user, token), dto.code));
  }

  @Delete('coupon')
  @ApiOperation({ summary: 'Remove the coupon' })
  async removeCoupon(@CurrentUser() user: AuthUser | undefined, @Headers(CART_TOKEN) token: string | undefined, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.cart.removeCoupon(this.ctx(user, token)));
  }

  @Put('gift-wrap')
  @ApiOperation({ summary: 'Turn gift wrap on or off' })
  async giftWrap(
    @CurrentUser() user: AuthUser | undefined,
    @Headers(CART_TOKEN) token: string | undefined,
    @Body() dto: GiftWrapDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.cart.setGiftWrap(this.ctx(user, token), dto.giftWrap));
  }

  @CustomerOnly()
  @Post('merge')
  @ApiOperation({ summary: 'After sign-in: move the guest cart into the customer cart' })
  merge(@CurrentUser() user: AuthUser, @Body() dto: MergeCartDto) {
    return this.cart.merge(user, dto.guestToken);
  }

  private ctx(user: AuthUser | undefined, token: string | undefined): CartContext {
    return { user, guestToken: token };
  }

  private respond<T extends { guestToken: string | null }>(res: Response, view: T): T {
    if (view.guestToken) res.setHeader(CART_TOKEN, view.guestToken);
    return view;
  }
}

@ApiTags('Wishlist')
@CustomerOnly()
@Controller('me/wishlist')
export class WishlistController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storefront: StorefrontService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Wishlist products (storefront summaries, newest first)' })
  async list(@CurrentUser() user: AuthUser) {
    const items = await this.prisma.wishlistItem.findMany({
      where: { customerId: user.customerId, product: { status: 'ACTIVE' } },
      orderBy: { createdAt: 'desc' },
      include: {
        product: {
          include: {
            brand: { select: { slug: true, name: true } },
            category: { select: { slug: true, name: true } },
            images: { orderBy: { position: 'asc' }, select: { url: true, alt: true } },
            variants: {
              where: { status: 'ACTIVE' },
              orderBy: { position: 'asc' },
              select: { id: true, sku: true, title: true, colour: true, colourHex: true, size: true, price: true, mrp: true },
            },
          },
        },
      },
    });
    const summaries = await this.storefront.summaries(items.map((item) => item.product));
    return summaries.map((product, i) => ({ addedAt: items[i]!.createdAt, product }));
  }

  @Get('ids')
  @ApiOperation({ summary: 'Just the product ids (for heart icons)' })
  async ids(@CurrentUser() user: AuthUser) {
    const items = await this.prisma.wishlistItem.findMany({
      where: { customerId: user.customerId },
      select: { productId: true },
    });
    return items.map((item) => item.productId);
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Add a product (no-op if already saved)' })
  async add(@CurrentUser() user: AuthUser, @Body() dto: WishlistItemDto): Promise<void> {
    const product = await this.prisma.product.findFirst({ where: { id: dto.productId, status: 'ACTIVE' } });
    if (!product) throw new NotFoundException('Product not found');
    const count = await this.prisma.wishlistItem.count({ where: { customerId: user.customerId } });
    if (count >= 500) throw new ConflictException('Your wishlist is full');
    await this.prisma.wishlistItem.upsert({
      where: { customerId_productId: { customerId: user.customerId!, productId: dto.productId } },
      update: {},
      create: { customerId: user.customerId!, productId: dto.productId },
    });
  }

  @Delete(':productId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Remove a product' })
  async remove(@CurrentUser() user: AuthUser, @Param('productId', ParseUUIDPipe) productId: string): Promise<void> {
    await this.prisma.wishlistItem.deleteMany({ where: { customerId: user.customerId, productId } });
  }
}
