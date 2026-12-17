import { ApiPropertyOptional, IntersectionType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ActiveStatus, LoyaltyTransactionType, LoyaltyTrigger } from '@brightxstain/database';
import { DateRangeQueryDto, PaginationQueryDto } from '../common/dto/pagination.dto.js';

export class CreateTierDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name!: string;

  /** Lifetime spend in paise needed for this tier. */
  @IsInt()
  @Min(0)
  minSpend!: number;

  /** Points earned per ₹100. */
  @IsInt()
  @Min(0)
  @Max(100)
  pointsPer100!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  pointsExpiryMonths?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  perks?: string[];

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsEnum(ActiveStatus)
  status?: ActiveStatus;
}
export class UpdateTierDto extends PartialType(CreateTierDto) {}

export class CreateRuleDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEnum(LoyaltyTrigger)
  trigger!: LoyaltyTrigger;

  /** Fixed points (signup, review, birthday, referral). */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  points?: number;

  /** Order points multiplier in basis points (10000 = 1x, 20000 = double points). */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  multiplierBps?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsEnum(ActiveStatus)
  status?: ActiveStatus;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startsAt?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endsAt?: Date;
}
export class UpdateRuleDto extends PartialType(CreateRuleDto) {}

export class AdjustPointsDto {
  @IsUUID()
  customerId!: string;

  /** Positive to add, negative to deduct. */
  @IsInt()
  @Min(-1_000_000)
  @Max(1_000_000)
  points!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  reason!: string;
}

export class LedgerQueryDto extends IntersectionType(PaginationQueryDto, DateRangeQueryDto) {
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ enum: LoyaltyTransactionType })
  @IsOptional()
  @IsEnum(LoyaltyTransactionType)
  type?: LoyaltyTransactionType;
}
