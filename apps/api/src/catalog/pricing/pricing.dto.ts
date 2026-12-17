import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';

export class BulkPriceUpdateDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5000)
  @IsUUID('all', { each: true })
  variantIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsUUID('all', { each: true })
  productIds?: string[];

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  brandId?: string;

  /** Which value to change. */
  @ApiProperty({ enum: ['PRICE', 'MRP', 'BOTH'] })
  @IsIn(['PRICE', 'MRP', 'BOTH'])
  field!: 'PRICE' | 'MRP' | 'BOTH';

  /** PERCENT: basis points (-1000 = 10% down). AMOUNT: paise delta. SET: absolute paise. */
  @ApiProperty({ enum: ['PERCENT', 'AMOUNT', 'SET'] })
  @IsIn(['PERCENT', 'AMOUNT', 'SET'])
  mode!: 'PERCENT' | 'AMOUNT' | 'SET';

  @IsInt()
  @Min(-100_000_000)
  @Max(100_000_000)
  value!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  reason!: string;
}

export class CreatePriceScheduleDto {
  /** Either variantIds or productId (all its variants). */
  @ValidateIf((dto: CreatePriceScheduleDto) => !dto.productId)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  variantIds?: string[];

  @ValidateIf((dto: CreatePriceScheduleDto) => !dto.variantIds)
  @IsUUID()
  productId?: string;

  /** Fixed sale price in paise. */
  @IsOptional()
  @IsInt()
  @Min(0)
  price?: number;

  /** Or a discount off the current price, in basis points (2000 = 20% off). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(9500)
  discountBps?: number;

  @Type(() => Date)
  @IsDate()
  startsAt!: Date;

  @Type(() => Date)
  @IsDate()
  endsAt!: Date;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
}

export class ScheduleQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  /** Only schedules running now. */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean;
}

export class PriceHistoryQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;
}
