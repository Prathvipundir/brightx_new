import { ApiProperty, ApiPropertyOptional, IntersectionType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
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
  IsUrl,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DateRangeQueryDto, PaginationQueryDto } from '../../common/dto/pagination.dto.js';

export class ShipmentLineDto {
  @ApiProperty()
  @IsUUID()
  orderItemId!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateShipmentDto {
  @ApiProperty()
  @IsUUID()
  carrierId!: string;

  @ApiPropertyOptional({ description: 'Defaults to the warehouse holding the reservation (required if several do)' })
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiPropertyOptional({
    description: 'Air waybill from the carrier. Required for manual carriers; integrated carriers (Shiprocket) assign it.',
  })
  @IsOptional()
  @Matches(/^[A-Za-z0-9-]{6,40}$/, { message: 'AWB must be 6-40 letters, digits or dashes' })
  awb?: string;

  @ApiPropertyOptional({ enum: ['SURFACE', 'EXPRESS', 'SAME_DAY'] })
  @IsOptional()
  @IsIn(['SURFACE', 'EXPRESS', 'SAME_DAY'])
  service?: 'SURFACE' | 'EXPRESS' | 'SAME_DAY';

  @ApiPropertyOptional({ description: 'Grams; defaults to the items’ catalogue weight' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100_000)
  weightGrams?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  packages?: number;

  @ApiPropertyOptional({ description: 'Shipping cost charged by the carrier (paise)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  cost?: number;

  @ApiPropertyOptional({ type: [ShipmentLineDto], description: 'Partial fulfilment: items and units in this parcel. Defaults to everything reserved in the warehouse.' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ShipmentLineDto)
  items?: ShipmentLineDto[];
}

export const TRACKING_STATUSES = ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RTO', 'EXCEPTION'] as const;
export type TrackingStatus = (typeof TRACKING_STATUSES)[number];

export class ShipmentEventDto {
  @ApiProperty({ enum: TRACKING_STATUSES })
  @IsIn(TRACKING_STATUSES)
  status!: TrackingStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  occurredAt?: Date;
}

export class ShipmentQueryDto extends IntersectionType(PaginationQueryDto, DateRangeQueryDto) {
  @ApiPropertyOptional({ description: 'Comma-separated shipment statuses' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  carrierId?: string;
}

export class CreateCarrierDto {
  @ApiProperty()
  @IsString()
  @Length(2, 80)
  name!: string;

  @ApiProperty({ example: 'BLUEDART' })
  @Matches(/^[A-Z0-9_]{2,30}$/)
  code!: string;

  @ApiPropertyOptional({ example: 'https://track.example.com/?awb={awb}' })
  @IsOptional()
  @IsUrl({ require_protocol: true })
  trackingUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsIn(['SURFACE', 'EXPRESS', 'SAME_DAY'], { each: true })
  services?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  codSupported?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  baseRate?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  ratePer500g?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  codFee?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  priority?: number;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export class UpdateCarrierDto extends PartialType(CreateCarrierDto) {}
