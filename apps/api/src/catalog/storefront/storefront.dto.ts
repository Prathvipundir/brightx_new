import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PAGINATION } from '@brightxstain/shared';
import { toList } from '../../common/utils/query.js';

export const STOREFRONT_SORTS = ['featured', 'newest', 'price-asc', 'price-desc', 'rating', 'popular', 'name'] as const;
export type StorefrontSort = (typeof STOREFRONT_SORTS)[number];

const list = ({ value }: { value: unknown }) => toList(value);
const bool = ({ value }: { value: unknown }) => value === true || value === 'true';

export class StorefrontProductQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PAGINATION.MAX_PAGE_SIZE)
  pageSize: number = 24;

  @ApiPropertyOptional({ enum: STOREFRONT_SORTS, default: 'featured' })
  @IsOptional()
  @IsIn(STOREFRONT_SORTS)
  sort: StorefrontSort = 'featured';

  /** Search in name, brand, category, subcategory and tags. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  /** Category slug (includes subcategories). */
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  subcategory?: string;

  /** Comma-separated brand slugs. */
  @ApiPropertyOptional({ type: String, example: 'maison-arlo,northbound' })
  @IsOptional()
  @Transform(list)
  @IsString({ each: true })
  brand?: string[];

  /** Comma-separated colour names. */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(list)
  @IsString({ each: true })
  colour?: string[];

  /** Comma-separated sizes. */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(list)
  @IsString({ each: true })
  size?: string[];

  /** Paise. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  /** Paise. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  /** e.g. `new`, `bestseller`, `trending`, `featured`. */
  @IsOptional()
  @IsString()
  tag?: string;

  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  inStock?: boolean;

  /** Only discounted items (price below MRP). */
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  onSale?: boolean;

  /** Comma-separated product ids (e.g. to hydrate a wishlist or recently viewed list). */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(list)
  @IsString({ each: true })
  ids?: string[];
}

export class SuggestQueryDto {
  @IsString()
  @MaxLength(100)
  q!: string;
}
