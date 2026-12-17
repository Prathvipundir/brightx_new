import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { PAGINATION, type PaginatedResponse, type PaginationMeta } from '@brightxstain/shared';

/**
 * Common list query: `?page=2&pageSize=50&sort=-createdAt,name&q=search`.
 * Each list endpoint extends this with its own filters.
 */
export class PaginationQueryDto {
  /** 1-based page number. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = PAGINATION.DEFAULT_PAGE;

  /** Items per page (max 100). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PAGINATION.MAX_PAGE_SIZE)
  pageSize: number = PAGINATION.DEFAULT_PAGE_SIZE;

  /**
   * Comma-separated sort fields; prefix with `-` for descending.
   * Allowed fields are listed on each endpoint.
   */
  @IsOptional()
  @IsString()
  @Matches(/^-?[A-Za-z.]+(,-?[A-Za-z.]+)*$/, { message: 'sort must look like "-createdAt,name"' })
  sort?: string;

  /** Free-text search. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class PaginationMetaDto implements PaginationMeta {
  @ApiProperty({ example: 1 })
  page!: number;
  @ApiProperty({ example: 20 })
  pageSize!: number;
  @ApiProperty({ example: 137 })
  totalItems!: number;
  @ApiProperty({ example: 7 })
  totalPages!: number;
}

export class PaginatedDto<T> implements PaginatedResponse<T> {
  data!: T[];
  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

/** Generic `{ data, meta }` response documented in Swagger via ApiPaginatedResponse. */
export function paginate<T>(data: T[], totalItems: number, query: { page: number; pageSize: number }): PaginatedResponse<T> {
  return {
    data,
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    },
  };
}

export const skipTake = (query: { page: number; pageSize: number }) => ({
  skip: (query.page - 1) * query.pageSize,
  take: query.pageSize,
});

export class DateRangeQueryDto {
  /** ISO date or date-time, inclusive. */
  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @Type(() => Date)
  from?: Date;

  /** ISO date or date-time, inclusive. */
  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @Type(() => Date)
  to?: Date;
}
