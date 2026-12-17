import { BadRequestException, Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, CustomerOnly, Public } from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { PlaceOrderDto, QuoteDto, ServiceabilityQueryDto } from './checkout.dto.js';
import { CheckoutService } from './checkout.service.js';

@ApiTags('Checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Public()
  @Get('serviceability')
  @ApiOperation({ summary: 'Delivery estimate, COD and express availability for a pincode' })
  serviceability(@Query() query: ServiceabilityQueryDto) {
    return this.checkout.serviceability(query.pincode);
  }

  @CustomerOnly()
  @Post('quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Price the bag for the chosen address, payment method, delivery speed and points',
    description: 'Returns totals with GST, shipping and fees, available payment methods and any issue that blocks ordering.',
  })
  quote(@CurrentUser() user: AuthUser, @Body() dto: QuoteDto) {
    return this.checkout.quote(user, dto);
  }

  @CustomerOnly()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('orders')
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Unique per checkout attempt; retries with the same key return the same order' })
  @ApiOperation({
    summary: 'Place the order',
    description:
      'Re-prices the bag, reserves stock, redeems coupon and points in one transaction. For online methods the response carries the gateway checkout data; for COD the order is confirmed immediately.',
  })
  place(@CurrentUser() user: AuthUser, @Body() dto: PlaceOrderDto, @Headers('idempotency-key') key?: string) {
    if (!key) throw new BadRequestException('Idempotency-Key header is required');
    return this.checkout.placeOrder(user, dto, key);
  }
}
