import { ApiProperty, ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DateRangeQueryDto, PaginationQueryDto } from '../../common/dto/pagination.dto.js';

export class ReturnLineDto {
  @ApiProperty()
  @IsUUID()
  orderItemId!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateReturnDto {
  @ApiProperty({ example: 'BX-100045' })
  @IsString()
  @Length(4, 30)
  orderNumber!: string;

  @ApiProperty({ type: [ReturnLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ReturnLineDto)
  items!: ReturnLineDto[];

  @ApiProperty({ example: 'Size too small' })
  @IsString()
  @Length(3, 200)
  reason!: string;

  @ApiPropertyOptional({ enum: ['REFUND', 'STORE_CREDIT'] })
  @IsOptional()
  @IsIn(['REFUND', 'STORE_CREDIT'])
  resolution?: 'REFUND' | 'STORE_CREDIT';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class ReturnQueryDto extends IntersectionType(PaginationQueryDto, DateRangeQueryDto) {
  @ApiPropertyOptional({ description: 'Comma-separated return statuses' })
  @IsOptional()
  @IsString()
  status?: string;
}

export class RejectReturnDto {
  @ApiProperty()
  @IsString()
  @Length(3, 300)
  reason!: string;
}

export class ReceiveReturnDto {
  @ApiProperty({ enum: ['RESELLABLE', 'DAMAGED'] })
  @IsIn(['RESELLABLE', 'DAMAGED'])
  condition!: 'RESELLABLE' | 'DAMAGED';

  @ApiPropertyOptional({ description: 'Where the units go. Defaults: resellable → default warehouse, damaged → returns warehouse.' })
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({ description: 'Refund immediately after receiving (default true)' })
  @IsOptional()
  @IsBoolean()
  refund?: boolean;
}

export class ReturnNoteDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
