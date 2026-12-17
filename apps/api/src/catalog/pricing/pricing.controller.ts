import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@brightxstain/database';
import { AuditAction, AuditResource, CurrentUser, StaffOnly } from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { paginate, skipTake } from '../../common/dto/pagination.dto.js';
import { parseSort } from '../../common/utils/query.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  BulkPriceUpdateDto,
  CreatePriceScheduleDto,
  PriceHistoryQueryDto,
  ScheduleQueryDto,
} from './pricing.dto.js';
import { PricingService } from './pricing.service.js';

const VARIANT_SUMMARY = {
  select: { id: true, sku: true, title: true, price: true, mrp: true, product: { select: { id: true, name: true } } },
} as const;

@ApiTags('Pricing')
@AuditResource('pricing')
@Controller('pricing')
export class PricingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
  ) {}

  @StaffOnly('pricing', 'edit')
  @AuditAction('bulk-price-update')
  @Post('bulk-update')
  @ApiOperation({
    summary: 'Change prices for many variants in one transaction',
    description: 'All-or-nothing: if any variant would end up priced above its MRP, nothing changes. Every change is recorded in the price history.',
  })
  bulkUpdate(@Body() dto: BulkPriceUpdateDto, @CurrentUser() user: AuthUser) {
    return this.pricing.bulkUpdate(dto, user);
  }

  @StaffOnly('pricing', 'view')
  @Get('history')
  @ApiOperation({ summary: 'Price change history', description: 'Sort fields: `createdAt`.' })
  async history(@Query() query: PriceHistoryQueryDto) {
    const where: Prisma.PriceChangeWhereInput = {
      variantId: query.variantId,
      variant: query.productId ? { productId: query.productId } : undefined,
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.priceChange.findMany({
        where,
        include: { variant: VARIANT_SUMMARY },
        orderBy: parseSort(query.sort, ['createdAt']),
        ...skipTake(query),
      }),
      this.prisma.priceChange.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  @StaffOnly('pricing', 'view')
  @Get('schedules')
  @ApiOperation({ summary: 'Sale price schedules', description: 'Sort fields: `startsAt`, `endsAt`, `price`.' })
  async schedules(@Query() query: ScheduleQueryDto) {
    const now = new Date();
    const where: Prisma.PriceScheduleWhereInput = {
      variantId: query.variantId,
      variant: query.productId ? { productId: query.productId } : undefined,
      ...(query.active ? { startsAt: { lte: now }, endsAt: { gte: now } } : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.priceSchedule.findMany({
        where,
        include: { variant: VARIANT_SUMMARY },
        orderBy: parseSort(query.sort, ['startsAt', 'endsAt', 'price'], '-startsAt'),
        ...skipTake(query),
      }),
      this.prisma.priceSchedule.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  @StaffOnly('pricing', 'create')
  @Post('schedules')
  @ApiOperation({ summary: 'Schedule a sale price for variants or a whole product' })
  createSchedule(@Body() dto: CreatePriceScheduleDto) {
    return this.pricing.createSchedule(dto);
  }

  @StaffOnly('pricing', 'delete')
  @Delete('schedules/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Cancel a sale schedule' })
  async deleteSchedule(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.prisma.priceSchedule.delete({ where: { id } });
  }
}
