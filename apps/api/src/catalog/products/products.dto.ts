import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ActiveStatus, ProductStatus } from '@brightxstain/database';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { SLUG } from '../taxonomy/taxonomy.dto.js';

const SKU = /^[A-Za-z0-9][A-Za-z0-9-_]{1,63}$/;

export class ProductSpecDto {
  @IsString()
  @MaxLength(60)
  label!: string;

  @IsString()
  @MaxLength(300)
  value!: string;
}

export class ProductImageDto {
  @IsUrl({ require_tld: false })
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  alt?: string;
}

export class ProductAttributeValueDto {
  @IsUUID()
  attributeId!: string;

  @IsString()
  @MaxLength(200)
  value!: string;
}

export class CreateVariantDto {
  @Matches(SKU, { message: 'sku may contain letters, numbers, hyphens and underscores' })
  sku!: string;

  /** Shown to customers, e.g. "Black / M". Generated from colour and size when omitted. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  colour?: string;

  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'colourHex must look like #1A2B3C' })
  colourHex?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  size?: string;

  /** Selling price in paise. */
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  price!: number;

  /** MRP in paise (≥ price). */
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  mrp!: number;

  /** Cost in paise. */
  @IsOptional()
  @IsInt()
  @Min(0)
  cost?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100_000)
  weightGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsEnum(ActiveStatus)
  status?: ActiveStatus;
}

export class UpdateVariantDto extends PartialType(OmitType(CreateVariantDto, ['sku'])) {
  /** Recorded in the price history when price or MRP changes. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  priceChangeReason?: string;
}

export class CreateProductDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @Matches(SLUG, { message: 'slug may contain lowercase letters, numbers and hyphens' })
  @MaxLength(220)
  slug?: string;

  @Matches(SKU, { message: 'sku may contain letters, numbers, hyphens and underscores' })
  sku!: string;

  @IsUUID()
  brandId!: string;

  @IsUUID()
  categoryId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  subcategory?: string;

  @IsOptional()
  @IsUUID()
  gstRateId?: string;

  @IsOptional()
  @Matches(/^\d{4,8}$/, { message: 'hsnCode must be 4-8 digits' })
  hsnCode?: string;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  highlights?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ProductSpecDto)
  specs?: ProductSpecDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  badges?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  sizeLabel?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100_000)
  weightGrams?: number;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  seoTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(320)
  seoDescription?: string;

  /** In display order; the first image is the main one. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  images?: ProductImageDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeValueDto)
  attributes?: ProductAttributeValueDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CreateVariantDto)
  variants!: CreateVariantDto[];
}

/** Variants are managed through /products/:id/variants. Images and attributes replace the lists. */
export class UpdateProductDto extends PartialType(OmitType(CreateProductDto, ['variants'])) {}

export class ProductQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  brandId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  featured?: boolean;
}
