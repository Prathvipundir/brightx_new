import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  AuditAction,
  AuditResource,
  CurrentUser,
  CustomerOnly,
  Public,
  SkipAudit,
  StaffOnly,
} from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import type { Env } from '../../config/env.validation.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RefundsService } from '../refunds/refunds.service.js';
import {
  ConfirmPaymentDto,
  MarkRefundProcessedDto,
  PaymentFailureDto,
  PaymentQueryDto,
  SimulatePaymentDto,
} from './payments.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
@AuditResource('payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @CustomerOnly()
  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm a gateway payment',
    description:
      'Called by the storefront with what the gateway checkout returned. The HMAC signature is verified server-side before the order is marked paid.',
  })
  confirm(@CurrentUser() user: AuthUser, @Body() dto: ConfirmPaymentDto) {
    return this.payments.confirm(user.customerId!, dto);
  }

  @CustomerOnly()
  @Post('failure')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Report a failed or abandoned checkout attempt (the order can be paid again until it expires)' })
  failure(@CurrentUser() user: AuthUser, @Body() dto: PaymentFailureDto) {
    return this.payments.reportFailure(user.customerId!, dto.providerOrderId, dto.reason ?? 'Payment was not completed');
  }

  @Public()
  @SkipThrottle()
  @SkipAudit()
  @Post('webhooks/:provider')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Payment gateway webhook',
    description: 'Signature-verified against the raw body (X-Razorpay-Signature). Duplicate events are ignored.',
  })
  webhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: unknown,
    @Headers('x-razorpay-signature') signature?: string,
    @Headers('x-razorpay-event-id') eventId?: string,
  ) {
    return this.payments.handleWebhook(provider, req.rawBody, signature, body, eventId);
  }

  @CustomerOnly()
  @Post('simulate')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  simulate(@Body() dto: SimulatePaymentDto) {
    if (this.config.get('NODE_ENV', { infer: true }) === 'production') throw new NotFoundException();
    return this.payments.simulate(dto.providerOrderId, dto.outcome);
  }

  @StaffOnly('payments', 'view')
  @Get()
  @ApiOperation({ summary: 'List payment transactions', description: 'Sort: `createdAt`, `amount`, `status`, `capturedAt`.' })
  list(@Query() query: PaymentQueryDto) {
    return this.payments.list(query);
  }

  @StaffOnly('payments', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Payment detail with refunds' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.payments.get(id);
  }
}

@ApiTags('Refunds')
@AuditResource('refunds')
@Controller('refunds')
export class RefundsController {
  constructor(
    private readonly refunds: RefundsService,
    private readonly prisma: PrismaService,
  ) {}

  @StaffOnly('refunds', 'view')
  @Get()
  @ApiOperation({ summary: 'List refunds (newest first)' })
  async list(@Query() query: PaymentQueryDto) {
    const where = {
      status: query.status ? { in: query.status.split(',') as never } : undefined,
      ...(query.q ? { OR: [{ number: { contains: query.q, mode: 'insensitive' as const } }, { order: { number: { contains: query.q, mode: 'insensitive' as const } } }] } : {}),
    };
    const [data, totalItems] = await Promise.all([
      this.prisma.refund.findMany({
        where,
        include: { order: { select: { id: true, number: true, email: true } }, creditNote: { select: { id: true, number: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.refund.count({ where }),
    ]);
    return { data, meta: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)) } };
  }

  @StaffOnly('refunds', 'edit')
  @AuditAction('mark-processed')
  @Post(':id/processed')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record a completed bank transfer for a pending refund' })
  processed(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MarkRefundProcessedDto) {
    return this.refunds.markProcessed(id, dto.reference);
  }

  @StaffOnly('refunds', 'edit')
  @AuditAction('retry')
  @Post(':id/retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retry a failed gateway refund' })
  retry(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.refunds.retry(id, { id: user.id, name: user.name });
  }
}
