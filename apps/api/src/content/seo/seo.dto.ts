import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';

const SITE_PATH = /^\/[A-Za-z0-9\-._~/%]*$/;

export class SeoQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['PAGE', 'PRODUCT', 'CATEGORY', 'BRAND', 'BLOG'] })
  @IsOptional()
  @IsIn(['PAGE', 'PRODUCT', 'CATEGORY', 'BRAND', 'BLOG'])
  entityType?: 'PAGE' | 'PRODUCT' | 'CATEGORY' | 'BRAND' | 'BLOG';
}

export class ResolveQueryDto {
  @ApiProperty({ example: '/products/silk-saree' })
  @IsString()
  @MaxLength(300)
  @Matches(SITE_PATH, { message: 'path must be a site path starting with /' })
  path!: string;
}

export class SeoEntryDto {
  @ApiProperty({ example: '/category/sarees' })
  @Matches(SITE_PATH, { message: 'path must start with / and contain only URL characters' })
  @MaxLength(300)
  path!: string;

  @ApiPropertyOptional({ enum: ['PAGE', 'PRODUCT', 'CATEGORY', 'BRAND', 'BLOG'] })
  @IsOptional()
  @IsIn(['PAGE', 'PRODUCT', 'CATEGORY', 'BRAND', 'BLOG'])
  entityType?: 'PAGE' | 'PRODUCT' | 'CATEGORY' | 'BRAND' | 'BLOG';

  @ApiProperty()
  @IsString()
  @Length(1, 160)
  name!: string;

  @ApiProperty({ description: 'Recommended ≤ 60 characters' })
  @IsString()
  @Length(1, 160)
  metaTitle!: string;

  @ApiProperty({ description: 'Recommended 70-160 characters' })
  @IsString()
  @Length(1, 320)
  metaDescription!: string;

  @ApiPropertyOptional({ description: 'Absolute URL or site path; defaults to the path itself' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  canonical?: string;

  @ApiPropertyOptional({ enum: ['index,follow', 'noindex,follow', 'index,nofollow', 'noindex,nofollow'] })
  @IsOptional()
  @IsIn(['index,follow', 'noindex,follow', 'index,nofollow', 'noindex,nofollow'])
  robots?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  ogImage?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  keywords?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  includeInSitemap?: boolean;
}

export class UpdateSeoEntryDto extends PartialType(SeoEntryDto) {}

export class RedirectDto {
  @ApiProperty({ example: '/old-collection' })
  @Matches(SITE_PATH, { message: 'fromPath must be a site path starting with /' })
  @MaxLength(300)
  fromPath!: string;

  @ApiProperty({ example: '/category/new-collection' })
  @IsString()
  @MaxLength(300)
  @Matches(/^(\/[A-Za-z0-9\-._~/%?=&]*|https:\/\/\S+)$/, { message: 'toPath must be a site path or an https URL' })
  toPath!: string;

  @ApiPropertyOptional({ enum: [301, 302, 307, 308] })
  @IsOptional()
  @IsIn([301, 302, 307, 308])
  statusCode?: number;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class UpdateRedirectDto extends PartialType(RedirectDto) {}

export class ImageQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Only images without ALT text' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  missingAlt?: boolean;
}

export class ImageAltDto {
  @ApiProperty({ description: 'Describe the image for screen readers and search engines' })
  @IsString()
  @Length(1, 200)
  alt!: string;
}
