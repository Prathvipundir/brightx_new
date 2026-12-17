import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ActiveStatus, NotificationChannel, NotificationStatus } from '@brightxstain/database';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';

export class CreateTemplateDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  /** Event key, e.g. `order.placed`, `order.shipped`, `refund.processed`. */
  @Matches(/^[a-z]+(\.[a-z-]+)+$/, { message: 'event must look like "order.placed"' })
  @MaxLength(60)
  event!: string;

  @IsEnum(NotificationChannel)
  channel!: NotificationChannel;

  @IsOptional()
  @IsIn(['en-IN', 'hi-IN'])
  locale?: string;

  /** Supports `{{placeholders}}`. Ignored for SMS. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  /** Supports `{{placeholders}}`, e.g. `{{name}}`, `{{orderNumber}}`, `{{total}}`. */
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  body!: string;

  @IsOptional()
  @IsEnum(ActiveStatus)
  status?: ActiveStatus;
}

export class UpdateTemplateDto extends PartialType(CreateTemplateDto) {}

export class TemplateQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  event?: string;

  @IsOptional()
  @IsEnum(NotificationChannel)
  channel?: NotificationChannel;

  @IsOptional()
  @IsEnum(ActiveStatus)
  status?: ActiveStatus;
}

export class InboxQueryDto extends PaginationQueryDto {
  /** Only unread notifications. */
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unread?: boolean;
}

export class OutboxQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(NotificationChannel)
  channel?: NotificationChannel;

  @IsOptional()
  @IsEnum(NotificationStatus)
  status?: NotificationStatus;

  @IsOptional()
  @IsString()
  event?: string;
}

export class PreviewTemplateDto {
  /** Sample values for the placeholders. */
  @ApiPropertyOptional({ example: { name: 'Ananya', orderNumber: 'BX-100045', total: '₹4,990' } })
  @IsOptional()
  data?: Record<string, unknown>;
}
