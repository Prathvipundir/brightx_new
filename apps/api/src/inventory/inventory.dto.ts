import { ApiPropertyOptional, IntersectionType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
} from 'class-validator';
import { ActiveStatus, StockMovementType, WarehouseType } from '@brightxstain/database';
import { INDIAN_PINCODE } from '../customers/customers.dto.js';
import { DateRangeQueryDto, PaginationQueryDto } from '../common/dto/pagination.dto.js';

export class CreateWarehouseDto {
  @Matches(/^[A-Z0-9-]{2,20}$/, { message: 'code must be 2-20 uppercase letters, digits or hyphens' })
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsEnum(WarehouseType)
  type?: WarehouseType;

  @IsString()
  @MinLength(3)
  @MaxLength(250)
  addressLine!: string;

  @IsString()
  @MaxLength(80)
  city!: string;

  @IsString()
  @MaxLength(80)
  state!: string;

  @Matches(INDIAN_PINCODE, { message: 'pincode must be a 6-digit Indian PIN code' })
  pincode!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  managerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  capacity?: number;

  /** Daily dispatch cut-off, HH:mm. */
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'cutoffTime must be HH:mm' })
  cutoffTime?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  /** Lower is picked first when allocating stock. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number;

  @IsOptional()
  @IsEnum(ActiveStatus)
  status?: ActiveStatus;
}
export class UpdateWarehouseDto extends PartialType(CreateWarehouseDto) {}

export class InventoryQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  /** Only rows at or below their reorder point. */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  lowStock?: boolean;
}

export class UpdateInventoryItemDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  reorderPoint?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  reorderQty?: number;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  bin?: string;
}

export class AdjustStockDto {
  @IsUUID()
  variantId!: string;

  @IsUUID()
  warehouseId!: string;

  /** Signed change to on-hand stock. RECEIPT must be positive. */
  @IsInt()
  @NotEquals(0)
  @Min(-100000)
  @Max(100000)
  quantity!: number;

  @ApiPropertyOptional({ enum: ['RECEIPT', 'ADJUSTMENT'], default: 'ADJUSTMENT' })
  @IsOptional()
  @IsIn(['RECEIPT', 'ADJUSTMENT'])
  type?: 'RECEIPT' | 'ADJUSTMENT';

  /** Purchase order, GRN or count sheet number. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  reference?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class TransferStockDto {
  @IsUUID()
  variantId!: string;

  @IsUUID()
  fromWarehouseId!: string;

  @IsUUID()
  toWarehouseId!: string;

  @IsInt()
  @Min(1)
  @Max(100000)
  quantity!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class MovementQueryDto extends IntersectionType(PaginationQueryDto, DateRangeQueryDto) {
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsEnum(StockMovementType)
  type?: StockMovementType;

  /** Order number, PO, etc. */
  @IsOptional()
  @IsString()
  reference?: string;
}
