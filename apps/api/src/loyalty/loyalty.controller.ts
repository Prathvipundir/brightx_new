import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@brightxstain/database';
import {
  AuditAction,
  AuditResource,
  CurrentUser,
  CustomerOnly,
  Public,
  StaffOnly,
} from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import { paginate, skipTake } from '../common/dto/pagination.dto.js';
import { dateRange, parseSort } from '../common/utils/query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AdjustPointsDto,
  CreateRuleDto,
  CreateTierDto,
  LedgerQueryDto,
  UpdateRuleDto,
  UpdateTierDto,
} from './loyalty.dto.js';
import { LoyaltyService } from './loyalty.service.js';

@ApiTags('Loyalty')
@AuditResource('loyalty')
@Controller('loyalty')
export class LoyaltyController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loyalty: LoyaltyService,
  ) {}

  /* ------------------------------ Public -------------------------------- */

  @Public()
  @Get('program')
  @ApiOperation({ summary: 'Active tiers and the rewards catalogue (for the storefront)' })
  async program() {
    const [tiers, rewards] = await Promise.all([
      this.prisma.loyaltyTier.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { minSpend: 'asc' },
        select: { id: true, name: true, minSpend: true, pointsPer100: true, perks: true },
      }),
      this.loyalty.rewards(),
    ]);
    return { tiers, rewards };
  }

  /* ----------------------------- Customer ------------------------------- */

  @CustomerOnly()
  @Get('me')
  @ApiOperation({ summary: "The signed-in customer's balance, tier, progress and recent history" })
  async mine(@CurrentUser() user: AuthUser) {
    const customer = await this.prisma.customer.findUniqueOrThrow({
      where: { id: user.customerId },
      include: { tier: true },
    });
    const [history, nextTier, vouchers] = await Promise.all([
      this.prisma.loyaltyTransaction.findMany({
        where: { customerId: customer.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.loyaltyTier.findFirst({
        where: { status: 'ACTIVE', minSpend: { gt: customer.totalSpent } },
        orderBy: { minSpend: 'asc' },
      }),
      this.prisma.coupon.findMany({
        where: { customerId: customer.id },
        orderBy: { createdAt: 'desc' },
        select: { code: true, name: true, endsAt: true, usedCount: true, createdAt: true },
      }),
    ]);
    return {
      balance: customer.pointsBalance,
      totalSpent: customer.totalSpent,
      tier: customer.tier,
      nextTier: nextTier && { name: nextTier.name, minSpend: nextTier.minSpend, remaining: nextTier.minSpend - customer.totalSpent },
      history,
      vouchers,
    };
  }

  @CustomerOnly()
  @Post('me/rewards/:rewardId/redeem')
  @ApiOperation({ summary: 'Exchange points for a single-use voucher code' })
  redeem(@CurrentUser() user: AuthUser, @Param('rewardId') rewardId: string) {
    return this.loyalty.redeemReward(user.customerId!, rewardId);
  }

  /* ------------------------------- Tiers -------------------------------- */

  @StaffOnly('loyalty', 'view')
  @Get('tiers')
  @ApiOperation({ summary: 'List tiers with member counts' })
  async tiers() {
    const tiers = await this.prisma.loyaltyTier.findMany({
      orderBy: { minSpend: 'asc' },
      include: { _count: { select: { customers: true } } },
    });
    return tiers.map(({ _count, ...tier }) => ({ ...tier, members: _count.customers }));
  }

  @StaffOnly('loyalty', 'create')
  @Post('tiers')
  @ApiOperation({ summary: 'Create a tier' })
  createTier(@Body() dto: CreateTierDto) {
    return this.prisma.loyaltyTier.create({ data: dto });
  }

  @StaffOnly('loyalty', 'edit')
  @Patch('tiers/:id')
  @ApiOperation({ summary: 'Update a tier' })
  updateTier(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTierDto) {
    return this.prisma.loyaltyTier.update({ where: { id }, data: dto });
  }

  @StaffOnly('loyalty', 'delete')
  @Delete('tiers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete a tier with no members' })
  async deleteTier(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const members = await this.prisma.customer.count({ where: { tierId: id } });
    if (members) throw new ConflictException(`This tier has ${members} members. Move them first or deactivate the tier.`);
    await this.prisma.loyaltyTier.delete({ where: { id } });
  }

  /* ------------------------------- Rules -------------------------------- */

  @StaffOnly('loyalty', 'view')
  @Get('rules')
  @ApiOperation({ summary: 'List earning rules' })
  rules() {
    return this.prisma.loyaltyRule.findMany({ orderBy: [{ trigger: 'asc' }, { createdAt: 'asc' }] });
  }

  @StaffOnly('loyalty', 'create')
  @Post('rules')
  @ApiOperation({ summary: 'Create an earning rule' })
  createRule(@Body() dto: CreateRuleDto) {
    return this.prisma.loyaltyRule.create({ data: dto });
  }

  @StaffOnly('loyalty', 'edit')
  @Patch('rules/:id')
  @ApiOperation({ summary: 'Update an earning rule' })
  updateRule(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRuleDto) {
    return this.prisma.loyaltyRule.update({ where: { id }, data: dto });
  }

  @StaffOnly('loyalty', 'delete')
  @Delete('rules/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete an earning rule' })
  async deleteRule(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.prisma.loyaltyRule.delete({ where: { id } });
  }

  /* ------------------------------ Ledger -------------------------------- */

  @StaffOnly('loyalty', 'view')
  @Get('transactions')
  @ApiOperation({ summary: 'Points ledger', description: 'Sort fields: `createdAt`, `points`.' })
  async transactions(@Query() query: LedgerQueryDto) {
    const where: Prisma.LoyaltyTransactionWhereInput = {
      customerId: query.customerId,
      type: query.type,
      createdAt: dateRange(query.from, query.to),
      ...(query.q?.trim()
        ? {
            OR: [
              { reason: { contains: query.q, mode: 'insensitive' } },
              { customer: { name: { contains: query.q, mode: 'insensitive' } } },
              { customer: { email: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.loyaltyTransaction.findMany({
        where,
        include: { customer: { select: { id: true, name: true, email: true } } },
        orderBy: parseSort(query.sort, ['createdAt', 'points']),
        ...skipTake(query),
      }),
      this.prisma.loyaltyTransaction.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  @StaffOnly('loyalty', 'create')
  @AuditAction('adjust-points')
  @Post('adjustments')
  @ApiOperation({ summary: 'Manually add or deduct points (goodwill, corrections)' })
  async adjust(@Body() dto: AdjustPointsDto, @CurrentUser() user: AuthUser) {
    this.loyalty.assertAdjustment(dto.points);
    return this.prisma.$transaction(async (tx) => {
      await this.loyalty.post(tx, {
        customerId: dto.customerId,
        type: 'ADJUST',
        points: dto.points,
        reason: dto.reason,
        actorName: user.name,
      });
      return tx.customer.findUniqueOrThrow({
        where: { id: dto.customerId },
        select: { id: true, name: true, pointsBalance: true },
      });
    });
  }

  @StaffOnly('loyalty', 'view')
  @Get('rewards')
  @ApiOperation({ summary: 'Rewards catalogue (edit it as the `rewards` CMS block)' })
  rewards() {
    return this.loyalty.rewards();
  }
}
