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
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ActiveStatus } from '@brightxstain/database';
import { AuditResource, Public, SkipAudit, StaffOnly } from '../../common/auth/auth.decorators.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isIntraState, splitGst } from './gst.math.js';

export class CreateGstRateDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  /** Rate in basis points (18% = 1800). */
  @IsInt()
  @Min(0)
  @Max(10000)
  rateBps!: number;

  /** Compensation cess in basis points. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  cessBps?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  /** Used for products without an explicit rate. Only one rate can be the default. */
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsEnum(ActiveStatus)
  status?: ActiveStatus;
}
export class UpdateGstRateDto extends PartialType(CreateGstRateDto) {}

export class CalculateGstDto {
  /** Amount in paise. */
  @IsInt()
  @Min(0)
  amount!: number;

  @IsInt()
  @Min(0)
  @Max(10000)
  rateBps!: number;

  /** Defaults to Settings → tax → pricesIncludeTax. */
  @IsOptional()
  @IsBoolean()
  inclusive?: boolean;

  /** Customer's state (place of supply). Compared with the store's registered state. */
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  placeOfSupply!: string;
}

@ApiTags('GST')
@AuditResource('gst')
@Controller('gst')
export class GstController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  @StaffOnly('gst', 'view')
  @Get('rates')
  @ApiOperation({ summary: 'List GST slabs with product counts' })
  async list() {
    const rates = await this.prisma.gstRate.findMany({
      orderBy: { rateBps: 'asc' },
      include: { _count: { select: { products: true } } },
    });
    return rates.map(({ _count, ...rate }) => ({ ...rate, productCount: _count.products }));
  }

  @StaffOnly('gst', 'create')
  @Post('rates')
  @ApiOperation({ summary: 'Create a GST slab' })
  create(@Body() dto: CreateGstRateDto) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.gstRate.updateMany({ data: { isDefault: false } });
      return tx.gstRate.create({ data: dto });
    });
  }

  @StaffOnly('gst', 'edit')
  @Patch('rates/:id')
  @ApiOperation({ summary: 'Update a GST slab (existing orders keep the rate they were taxed at)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGstRateDto) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.gstRate.updateMany({ where: { id: { not: id } }, data: { isDefault: false } });
      return tx.gstRate.update({ where: { id }, data: dto });
    });
  }

  @StaffOnly('gst', 'delete')
  @Delete('rates/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete an unused GST slab' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const products = await this.prisma.product.count({ where: { gstRateId: id } });
    if (products) throw new ConflictException(`${products} products use this rate`);
    await this.prisma.gstRate.delete({ where: { id } });
  }

  @Public()
  @SkipAudit()
  @Post('calculate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Split an amount into taxable value and CGST/SGST or IGST',
    description: 'Intra-state when the place of supply equals the store state (Settings → store → state).',
  })
  async calculate(@Body() dto: CalculateGstDto) {
    const [store, tax] = await Promise.all([this.settings.get('store'), this.settings.get('tax')]);
    const intraState = isIntraState(store.state, dto.placeOfSupply);
    return {
      supplierState: store.state,
      placeOfSupply: dto.placeOfSupply,
      intraState,
      ...splitGst({
        amount: dto.amount,
        rateBps: dto.rateBps,
        inclusive: dto.inclusive ?? tax.pricesIncludeTax,
        intraState,
      }),
    };
  }
}
