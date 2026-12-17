import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDate, IsDefined, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';

const PAGE_TYPES = ['HOME', 'LANDING', 'CONTENT', 'BLOG'] as const;
const PAGE_STATUSES = ['DRAFT', 'PUBLISHED', 'SCHEDULED'] as const;

export class CmsPageQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PAGE_TYPES })
  @IsOptional()
  @IsIn(PAGE_TYPES)
  type?: (typeof PAGE_TYPES)[number];

  @ApiPropertyOptional({ enum: PAGE_STATUSES })
  @IsOptional()
  @IsIn(PAGE_STATUSES)
  status?: (typeof PAGE_STATUSES)[number];
}

export class CmsPageDto {
  @ApiProperty()
  @IsString()
  @Length(1, 200)
  title!: string;

  @ApiPropertyOptional({ description: 'Generated from the title when omitted' })
  @IsOptional()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'slug may contain lowercase letters, digits and dashes' })
  @MaxLength(200)
  slug?: string;

  @ApiPropertyOptional({ enum: PAGE_TYPES })
  @IsOptional()
  @IsIn(PAGE_TYPES)
  type?: (typeof PAGE_TYPES)[number];

  @ApiPropertyOptional({ enum: PAGE_STATUSES })
  @IsOptional()
  @IsIn(PAGE_STATUSES)
  status?: (typeof PAGE_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  excerpt?: string;

  @ApiPropertyOptional({ description: 'Ordered page sections: [{ id, type, visible, settings }]' })
  @IsOptional()
  @IsArray()
  sections?: Record<string, unknown>[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  authorName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  seoTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(320)
  seoDescription?: string;

  @ApiPropertyOptional({ description: 'For SCHEDULED pages' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  publishAt?: Date;
}

export class UpdateCmsPageDto extends PartialType(CmsPageDto) {}

export class CmsBlockDto {
  @ApiProperty()
  @IsString()
  @Length(1, 160)
  title!: string;

  @ApiProperty({ description: 'Block content (shape depends on the block)' })
  @IsDefined()
  content!: unknown;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class BlockKeysQueryDto {
  @ApiProperty({ example: 'announcements,faq' })
  @Matches(/^[a-z0-9-]+(,[a-z0-9-]+)*$/)
  keys!: string;
}
