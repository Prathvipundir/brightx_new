import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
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
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';

export const CAMPAIGN_CHANNELS = ['EMAIL', 'SMS', 'WHATSAPP', 'PUSH'] as const;

export class AudienceDto {
  @ApiPropertyOptional({ type: [String], description: 'Customer segments (NEW, REGULAR, VIP, AT_RISK, …)' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  segments?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  tierIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  minOrders?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  maxOrders?: number;

  @ApiPropertyOptional({ description: 'No order in the last N days' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  inactiveDays?: number;

  @ApiPropertyOptional({ description: 'Has items in the bag' })
  @IsOptional()
  @IsBoolean()
  hasCartItems?: boolean;
}

export class CampaignDto {
  @ApiProperty()
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiProperty({ enum: CAMPAIGN_CHANNELS })
  @IsIn(CAMPAIGN_CHANNELS)
  channel!: (typeof CAMPAIGN_CHANNELS)[number];

  @ApiPropertyOptional({ type: AudienceDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AudienceDto)
  audience?: AudienceDto;

  @ApiPropertyOptional({ description: 'Email subject / push title' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  @ApiProperty({ description: 'Message. Placeholders: {{name}}, {{couponCode}}, {{storeName}}, {{url}}' })
  @IsString()
  @Length(1, 5000)
  body!: string;

  @ApiPropertyOptional({ description: 'WhatsApp approved template name (required for WhatsApp marketing)' })
  @IsOptional()
  @Matches(/^[a-z0-9_]{1,120}$/, { message: 'template names use lowercase letters, digits and underscores' })
  templateName?: string;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @Matches(/^[a-z]{2}(_[A-Z]{2})?$/)
  templateLang?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  couponCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_protocol: true, require_tld: false })
  url?: string;
}

export class UpdateCampaignDto extends PartialType(CampaignDto) {}

export class ScheduleCampaignDto {
  @ApiPropertyOptional({ description: 'Send at this time; omit to send now' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  scheduledAt?: Date;
}

export class TestCampaignDto {
  @ApiProperty({ description: 'Email address or mobile number to send a test to' })
  @IsString()
  @Length(5, 254)
  to!: string;
}

export class CampaignQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['DRAFT', 'SCHEDULED', 'SENDING', 'SENT', 'CANCELLED', 'FAILED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'SCHEDULED', 'SENDING', 'SENT', 'CANCELLED', 'FAILED'])
  status?: string;
}

export class PushSubscriptionDto {
  @ApiProperty()
  @IsUrl({ require_protocol: true, protocols: ['https'] })
  @MaxLength(2000)
  endpoint!: string;

  @ApiProperty()
  @Matches(/^[A-Za-z0-9_-]{80,100}$/, { message: 'p256dh is not a valid key' })
  p256dh!: string;

  @ApiProperty()
  @Matches(/^[A-Za-z0-9_-]{16,30}$/, { message: 'auth is not a valid secret' })
  auth!: string;
}

export class UnsubscribePushDto {
  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  endpoint!: string;
}

export class ReferralQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['PENDING', 'REWARDED', 'VOID'] })
  @IsOptional()
  @IsIn(['PENDING', 'REWARDED', 'VOID'])
  status?: string;
}
