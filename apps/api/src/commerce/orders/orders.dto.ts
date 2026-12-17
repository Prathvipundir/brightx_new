import { ApiProperty, ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsInt, IsOptional, Min, IsString, Length, Matches, MaxLength } from 'class-validator';
import { DateRangeQueryDto, PaginationQueryDto } from '../../common/dto/pagination.dto.js';

export class OrderQueryDto extends IntersectionType(PaginationQueryDto, DateRangeQueryDto) {
  @ApiPropertyOptional({ description: 'Comma-separated order statuses' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Comma-separated payment statuses' })
  @IsOptional()
  @IsString()
  paymentStatus?: string;

  @ApiPropertyOptional({ description: 'Comma-separated payment methods' })
  @IsOptional()
  @IsString()
  paymentMethod?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  tag?: string;
}

export class CancelOrderDto {
  @ApiProperty({ example: 'Ordered the wrong size' })
  @IsString()
  @Length(3, 300)
  reason!: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: ['PROCESSING', 'PACKED'] })
  @IsIn(['PROCESSING', 'PACKED'])
  status!: 'PROCESSING' | 'PACKED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class OrderNoteDto {
  @ApiProperty()
  @IsString()
  @Length(1, 500)
  note!: string;
}

export class OrderTagsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags!: string[];
}

export class TrackOrderDto {
  @ApiProperty({ example: 'BX-100045' })
  @IsString()
  @Matches(/^[A-Z]{2,5}-\d{4,10}$/i)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  number!: string;

  @ApiProperty()
  @IsEmail()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email!: string;
}

export class StaffRefundDto {
  @ApiPropertyOptional({ description: 'Paise. Defaults to everything still refundable.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amount?: number;

  @ApiProperty()
  @IsString()
  @Length(3, 300)
  reason!: string;

  @ApiPropertyOptional({ enum: ['ORIGINAL', 'STORE_CREDIT', 'BANK_TRANSFER'] })
  @IsOptional()
  @IsIn(['ORIGINAL', 'STORE_CREDIT', 'BANK_TRANSFER'])
  method?: 'ORIGINAL' | 'STORE_CREDIT' | 'BANK_TRANSFER';
}
