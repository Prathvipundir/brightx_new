import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { type Prisma, ReviewStatus } from '@brightxstain/database';
import {
  AuditAction,
  AuditResource,
  CurrentUser,
  CustomerOnly,
  Public,
  StaffOnly,
} from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto.js';
import { parseSort, searchAny } from '../../common/utils/query.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { LoyaltyService } from '../../loyalty/loyalty.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export class CreateReviewDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;
}

export class PublicReviewQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize: number = 10;

  @ApiPropertyOptional({ enum: ['newest', 'highest', 'lowest', 'helpful'] })
  @IsOptional()
  @IsIn(['newest', 'highest', 'lowest', 'helpful'])
  sort: 'newest' | 'highest' | 'lowest' | 'helpful' = 'newest';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;
}

export class AdminReviewQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ReviewStatus)
  status?: ReviewStatus;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;
}

export class ModerateReviewDto {
  @IsEnum(ReviewStatus)
  status!: ReviewStatus;
}

export class ReplyReviewDto {
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  reply!: string;
}

const PUBLIC_SORT = {
  newest: [{ createdAt: 'desc' }],
  highest: [{ rating: 'desc' }, { createdAt: 'desc' }],
  lowest: [{ rating: 'asc' }, { createdAt: 'desc' }],
  helpful: [{ helpfulCount: 'desc' }, { createdAt: 'desc' }],
} satisfies Record<string, Prisma.ReviewOrderByWithRelationInput[]>;

@Injectable()
export class ReviewsService {
  constructor(
    private readonly loyalty: LoyaltyService,
  ) {}

  /** Recomputes a product's average and count from approved reviews. */
  async refreshRating(tx: Prisma.TransactionClient, productId: string): Promise<void> {
    const stats = await tx.review.aggregate({
      where: { productId, status: 'APPROVED' },
      _avg: { rating: true },
      _count: true,
    });
    await tx.product.update({
      where: { id: productId },
      data: { ratingAvg: Math.round((stats._avg.rating ?? 0) * 10) / 10, reviewCount: stats._count },
    });
  }

  /** Awards the review loyalty rule once per review, the first time it is approved. */
  async rewardOnce(tx: Prisma.TransactionClient, review: { id: string; customerId: string }): Promise<void> {
    const reason = `Review reward #${review.id.slice(-8)}`;
    const already = await tx.loyaltyTransaction.count({ where: { customerId: review.customerId, reason } });
    if (!already) await this.loyalty.awardTrigger(tx, review.customerId, 'REVIEW', reason);
  }
}

@ApiTags('Reviews')
@AuditResource('reviews')
@Controller()
export class ReviewsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly reviews: ReviewsService,
  ) {}

  @Public()
  @Get('catalog/products/:slug/reviews')
  @ApiOperation({ summary: 'Approved reviews with the star distribution' })
  async list(@Param('slug') slug: string, @Query() query: PublicReviewQueryDto) {
    const product = await this.productBySlug(slug);
    const where: Prisma.ReviewWhereInput = { productId: product.id, status: 'APPROVED', rating: query.rating };
    const [data, total, distribution] = await this.prisma.$transaction([
      this.prisma.review.findMany({
        where,
        orderBy: [...PUBLIC_SORT[query.sort], { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true, rating: true, title: true, body: true, authorName: true, authorLocation: true,
          variantLabel: true, verifiedPurchase: true, helpfulCount: true, reply: true, repliedAt: true, createdAt: true,
        },
      }),
      this.prisma.review.count({ where }),
      this.prisma.review.groupBy({
        by: ['rating'],
        where: { productId: product.id, status: 'APPROVED' },
        _count: true,
        orderBy: { rating: 'desc' },
      }),
    ]);
    return {
      ...paginate(data, total, query),
      summary: {
        average: product.ratingAvg,
        count: product.reviewCount,
        distribution: [5, 4, 3, 2, 1].map((stars) => ({
          stars,
          count: distribution.find((d) => d.rating === stars)?._count ?? 0,
        })),
      },
    };
  }

  @Public()
  @Get('catalog/reviews/featured')
  @ApiOperation({ summary: 'Highly rated, verified reviews with substance, for the home page' })
  featured() {
    return this.prisma.review.findMany({
      where: { status: 'APPROVED', rating: 5, verifiedPurchase: true, product: { status: 'ACTIVE' } },
      orderBy: [{ helpfulCount: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      take: 6,
      select: {
        id: true, rating: true, title: true, body: true, authorName: true, authorLocation: true, createdAt: true,
        product: { select: { name: true, slug: true } },
      },
    });
  }

  @CustomerOnly()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('catalog/products/:slug/reviews')
  @ApiOperation({
    summary: 'Write a review (one per product)',
    description: 'Marked as a verified purchase when the customer has a delivered order for the product. Held for moderation unless auto-approve is on.',
  })
  async create(@Param('slug') slug: string, @Body() dto: CreateReviewDto, @CurrentUser() user: AuthUser) {
    const product = await this.productBySlug(slug);
    const settings = await this.settings.get('reviews');
    const purchase = await this.prisma.orderItem.findFirst({
      where: {
        productId: product.id,
        order: { customerId: user.customerId, status: 'DELIVERED' },
        review: null,
      },
      orderBy: { order: { placedAt: 'desc' } },
    });
    if (settings.requirePurchase && !purchase) {
      throw new ForbiddenException('Only customers who received this product can review it');
    }
    const existing = await this.prisma.review.findUnique({
      where: { productId_customerId: { productId: product.id, customerId: user.customerId! } },
    });
    if (existing) throw new ConflictException('You have already reviewed this product');
    const status = settings.autoApprove ? 'APPROVED' : 'PENDING';
    return this.prisma.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          productId: product.id,
          customerId: user.customerId!,
          orderItemId: purchase?.id ?? null,
          variantLabel: purchase?.variantTitle ?? null,
          rating: dto.rating,
          title: dto.title,
          body: dto.body,
          authorName: user.name,
          authorLocation: dto.location,
          verifiedPurchase: Boolean(purchase),
          status,
        },
      });
      if (status === 'APPROVED') {
        await this.reviews.refreshRating(tx, product.id);
        await this.reviews.rewardOnce(tx, review);
      }
      return review;
    });
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('reviews/:id/helpful')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Vote a review helpful' })
  async helpful(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const { count } = await this.prisma.review.updateMany({
      where: { id, status: 'APPROVED' },
      data: { helpfulCount: { increment: 1 } },
    });
    if (!count) throw new NotFoundException('Review not found');
  }

  @CustomerOnly()
  @Get('me/reviews')
  @ApiOperation({ summary: "The signed-in customer's reviews" })
  mine(@CurrentUser() user: AuthUser) {
    return this.prisma.review.findMany({
      where: { customerId: user.customerId },
      include: { product: { select: { id: true, slug: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /* ------------------------------ Moderation ---------------------------- */

  @StaffOnly('reviews', 'view')
  @Get('reviews')
  @ApiOperation({ summary: 'All reviews for moderation', description: 'Sort fields: `createdAt`, `rating`, `helpfulCount`.' })
  async adminList(@Query() query: AdminReviewQueryDto) {
    const where: Prisma.ReviewWhereInput = {
      status: query.status,
      productId: query.productId,
      rating: query.rating,
      ...searchAny(query.q, ['title', 'body', 'authorName', 'product.name']),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.review.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, slug: true } },
          customer: { select: { id: true, name: true, email: true } },
        },
        orderBy: parseSort(query.sort, ['createdAt', 'rating', 'helpfulCount']),
        ...skipTake(query),
      }),
      this.prisma.review.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  @StaffOnly('reviews', 'edit')
  @AuditAction('moderate')
  @Patch('reviews/:id/status')
  @ApiOperation({ summary: 'Approve, reject or flag a review (updates the product rating)' })
  async moderate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerateReviewDto) {
    return this.prisma.$transaction(async (tx) => {
      const review = await tx.review.update({ where: { id }, data: { status: dto.status } });
      await this.reviews.refreshRating(tx, review.productId);
      if (dto.status === 'APPROVED') await this.reviews.rewardOnce(tx, review);
      return review;
    });
  }

  @StaffOnly('reviews', 'edit')
  @AuditAction('reply')
  @Post('reviews/:id/reply')
  @ApiOperation({ summary: 'Publish a store reply under a review' })
  reply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyReviewDto) {
    return this.prisma.review.update({ where: { id }, data: { reply: dto.reply, repliedAt: new Date() } });
  }

  @StaffOnly('reviews', 'delete')
  @Delete('reviews/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete a review' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const review = await tx.review.delete({ where: { id } });
      await this.reviews.refreshRating(tx, review.productId);
    });
  }

  private async productBySlug(slug: string) {
    const product = await this.prisma.product.findFirst({
      where: { slug, status: 'ACTIVE' },
      select: { id: true, ratingAvg: true, reviewCount: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }
}
