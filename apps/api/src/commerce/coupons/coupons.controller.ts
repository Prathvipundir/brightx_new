import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  CouponKind,
  CouponScope,
  CouponStatus,
  CouponType,
  type Prisma,
} from '@brightxstain/database';
import { AuditResource, StaffOnly } from '../../common/auth/auth.decorators.js';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto.js';
import { parseSort, searchAny } from '../../common/utils/query.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export class CreateCouponDto {
  @IsOptional()
  @IsEnum(CouponKind)
  kind?: CouponKind;

  /** Required for COUPON; automatic promotions have no code. Stored upper-case. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z0-9_-]{3,40}$/, { message: 'code may contain 3-40 letters, digits, - and _' })
  code?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsEnum(CouponType)
  type!: CouponType;

  /** PERCENT: basis points (1000 = 10%). FIXED: paise. */
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  value!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minOrderAmount?: number;

  /** Cap for percentage discounts (paise). 0 = no cap. */
  @IsOptional()
  @IsInt()
  @Min(0)
  maxDiscount?: number;

  /** 0 = unlimited. */
  @IsOptional()
  @IsInt()
  @Min(0)
  usageLimit?: number;

  /** 0 = unlimited. */
  @IsOptional()
  @IsInt()
  @Min(0)
  perCustomerLimit?: number;

  @IsOptional()
  @IsEnum(CouponScope)
  scope?: CouponScope;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  categoryIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  brandIds?: string[];

  @IsOptional()
  @IsBoolean()
  firstOrderOnly?: boolean;

  @IsOptional()
  @IsBoolean()
  combinable?: boolean;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startsAt?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endsAt?: Date;

  @IsOptional()
  @IsEnum(CouponStatus)
  status?: CouponStatus;
}
export class UpdateCouponDto extends PartialType(CreateCouponDto) {}

export class CouponQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(CouponKind)
  kind?: CouponKind;

  @IsOptional()
  @IsEnum(CouponStatus)
  status?: CouponStatus;

  @IsOptional()
  @IsEnum(CouponType)
  type?: CouponType;
}

@ApiTags('Coupons')
@AuditResource('coupons')
@Controller('coupons')
export class CouponsController {
  constructor(private readonly prisma: PrismaService) {}

  @StaffOnly('coupons', 'view')
  @Get()
  @ApiOperation({
    summary: 'List coupons and automatic promotions with usage and attributed revenue',
    description: 'Sort fields: `createdAt`, `name`, `code`, `usedCount`, `endsAt`. Personal loyalty vouchers are excluded unless `q` is given.',
  })
  async list(@Query() query: CouponQueryDto) {
    const where: Prisma.CouponWhereInput = {
      kind: query.kind,
      status: query.status,
      type: query.type,
      customerId: query.q ? undefined : null,
      ...searchAny(query.q, ['code', 'name']),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.coupon.findMany({
        where,
        include: { categories: { select: { id: true, name: true } }, brands: { select: { id: true, name: true } } },
        orderBy: parseSort(query.sort, ['createdAt', 'name', 'code', 'usedCount', 'endsAt']),
        ...skipTake(query),
      }),
      this.prisma.coupon.count({ where }),
    ]);
    const stats = await this.prisma.couponRedemption.groupBy({
      by: ['couponId'],
      where: { couponId: { in: rows.map((r) => r.id) }, voidedAt: null },
      _sum: { discount: true },
    });
    const revenue = await this.prisma.order.groupBy({
      by: ['couponId'],
      where: { couponId: { in: rows.map((r) => r.id) }, status: { not: 'CANCELLED' } },
      _sum: { grandTotal: true },
    });
    const data = rows.map((row) => ({
      ...row,
      discountGiven: stats.find((s) => s.couponId === row.id)?._sum.discount ?? 0,
      revenue: revenue.find((r) => r.couponId === row.id)?._sum.grandTotal ?? 0,
    }));
    return paginate(data, total, query);
  }

  @StaffOnly('coupons', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Get a coupon' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const coupon = await this.prisma.coupon.findUnique({
      where: { id },
      include: { categories: { select: { id: true, name: true } }, brands: { select: { id: true, name: true } } },
    });
    if (!coupon) throw new NotFoundException('Coupon not found');
    return coupon;
  }

  @StaffOnly('coupons', 'view')
  @Get(':id/redemptions')
  @ApiOperation({ summary: 'Orders that used this coupon' })
  async redemptions(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto) {
    const where = { couponId: id };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.couponRedemption.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, email: true } },
          order: { select: { id: true, number: true, grandTotal: true, status: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...skipTake(query),
      }),
      this.prisma.couponRedemption.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  @StaffOnly('coupons', 'create')
  @Post()
  @ApiOperation({ summary: 'Create a coupon or automatic promotion' })
  create(@Body() { categoryIds, brandIds, ...dto }: CreateCouponDto) {
    this.validate(dto);
    return this.prisma.coupon.create({
      data: {
        ...dto,
        code: dto.kind === 'AUTOMATIC' ? null : dto.code,
        categories: categoryIds ? { connect: categoryIds.map((cid) => ({ id: cid })) } : undefined,
        brands: brandIds ? { connect: brandIds.map((bid) => ({ id: bid })) } : undefined,
      },
    });
  }

  @StaffOnly('coupons', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a coupon (categoryIds/brandIds replace the lists)' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() { categoryIds, brandIds, ...dto }: UpdateCouponDto) {
    const existing = await this.get(id);
    this.validate({ ...existing, ...dto } as CreateCouponDto);
    return this.prisma.coupon.update({
      where: { id },
      data: {
        ...dto,
        categories: categoryIds ? { set: categoryIds.map((cid) => ({ id: cid })) } : undefined,
        brands: brandIds ? { set: brandIds.map((bid) => ({ id: bid })) } : undefined,
      },
    });
  }

  @StaffOnly('coupons', 'delete')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete an unused coupon (used ones must be disabled)' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const used = await this.prisma.couponRedemption.count({ where: { couponId: id } });
    if (used) throw new ConflictException('This coupon has been used. Disable it instead.');
    await this.prisma.coupon.delete({ where: { id } });
  }

  private validate(dto: Partial<CreateCouponDto>): void {
    if ((dto.kind ?? 'COUPON') === 'COUPON' && !dto.code) throw new BadRequestException('code is required for coupons');
    if (dto.type === 'PERCENT' && (dto.value ?? 0) > 10_000) throw new BadRequestException('A percentage cannot exceed 100%');
    if (dto.startsAt && dto.endsAt && dto.endsAt <= dto.startsAt) throw new BadRequestException('endsAt must be after startsAt');
  }
}
