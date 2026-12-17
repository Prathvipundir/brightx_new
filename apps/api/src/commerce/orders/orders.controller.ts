import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  AuditAction,
  AuditResource,
  CurrentUser,
  CustomerOnly,
  Public,
  StaffOnly,
} from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import {
  CancelOrderDto,
  OrderNoteDto,
  OrderQueryDto,
  OrderTagsDto,
  StaffRefundDto,
  TrackOrderDto,
  UpdateOrderStatusDto,
} from './orders.dto.js';
import { OrdersService } from './orders.service.js';

const actor = (user: AuthUser) => ({ id: user.id, name: user.name });

@ApiTags('Orders')
@Controller('me/orders')
@CustomerOnly()
export class MyOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
    private readonly invoices: InvoicesService,
  ) {}

  @Get()
  @ApiOperation({ summary: "The signed-in customer's orders (newest first)" })
  list(@CurrentUser() user: AuthUser, @Query() query: OrderQueryDto) {
    return this.orders.customerList(user.customerId!, query);
  }

  @Get(':number')
  @ApiOperation({ summary: 'Order detail with timeline, shipments, returns, refunds and invoices' })
  detail(@CurrentUser() user: AuthUser, @Param('number') number: string) {
    return this.orders.customerDetail(user.customerId!, number.toUpperCase());
  }

  @Post(':number/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an order before it is packed (refund is automatic)' })
  cancel(@CurrentUser() user: AuthUser, @Param('number') number: string, @Body() dto: CancelOrderDto) {
    return this.orders.cancelByCustomer(user.customerId!, number.toUpperCase(), dto.reason);
  }

  @Post(':number/pay')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start (or retry) online payment for an unpaid order' })
  async pay(@CurrentUser() user: AuthUser, @Param('number') number: string) {
    const order = await this.orders.customerDetail(user.customerId!, number.toUpperCase());
    return this.payments.startAttempt(order.id, user.customerId);
  }

  @Get(':number/invoices/:invoiceId')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiProduces('text/html')
  @ApiOperation({ summary: 'Printable tax invoice / credit note' })
  async invoice(@CurrentUser() user: AuthUser, @Param('number') number: string, @Param('invoiceId', ParseUUIDPipe) invoiceId: string) {
    const invoice = await this.invoices.get(invoiceId);
    if (invoice.order.customerId !== user.customerId || invoice.order.number !== number.toUpperCase()) {
      throw new NotFoundException('Invoice not found');
    }
    return this.invoices.renderHtml(invoice);
  }
}

@ApiTags('Orders')
@Controller('orders')
@AuditResource('orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly invoices: InvoicesService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('track')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Track an order by number and email (no sign-in needed)' })
  track(@Body() dto: TrackOrderDto) {
    return this.orders.track(dto.number, dto.email);
  }

  @StaffOnly('orders', 'view')
  @Get()
  @ApiOperation({
    summary: 'List orders',
    description: 'Filters: status, paymentStatus, paymentMethod (comma-separated), customerId, tag, from/to. Sort: `placedAt`, `grandTotal`, `number`, `status`. Search: number, email, phone, customer name.',
  })
  list(@Query() query: OrderQueryDto) {
    return this.orders.list(query);
  }

  @StaffOnly('orders', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Order detail (staff view, including allocations and internal notes)' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.detail(id);
  }

  @StaffOnly('orders', 'edit')
  @AuditAction('status')
  @Patch(':id/status')
  @ApiOperation({ summary: 'Move to processing / packed (shipping states follow shipments)' })
  status(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOrderStatusDto, @CurrentUser() user: AuthUser) {
    return this.orders.setStatus(id, dto.status, dto.note, actor(user));
  }

  @StaffOnly('orders', 'edit')
  @AuditAction('add-note')
  @Post(':id/notes')
  @ApiOperation({ summary: 'Add an internal note to the timeline' })
  note(@Param('id', ParseUUIDPipe) id: string, @Body() dto: OrderNoteDto, @CurrentUser() user: AuthUser) {
    return this.orders.addNote(id, dto.note, actor(user));
  }

  @StaffOnly('orders', 'edit')
  @Put(':id/tags')
  @ApiOperation({ summary: 'Replace the order tags' })
  tags(@Param('id', ParseUUIDPipe) id: string, @Body() dto: OrderTagsDto) {
    return this.orders.setTags(id, dto.tags);
  }

  @StaffOnly('orders', 'edit')
  @AuditAction('cancel')
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel before dispatch (releases stock, voids coupon, returns points, refunds payment)' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelOrderDto, @CurrentUser() user: AuthUser) {
    return this.orders.staffCancel(id, dto.reason, actor(user));
  }

  @StaffOnly('refunds', 'create')
  @AuditAction('refund')
  @Post(':id/refunds')
  @ApiOperation({ summary: 'Issue a refund (goodwill / adjustment). Returns create refunds automatically.' })
  refund(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffRefundDto, @CurrentUser() user: AuthUser) {
    return this.orders.staffRefund(id, dto, actor(user));
  }

  @StaffOnly('orders', 'view')
  @Get(':id/invoices/:invoiceId')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiProduces('text/html')
  @ApiOperation({ summary: 'Printable tax invoice / credit note' })
  async invoice(@Param('id', ParseUUIDPipe) id: string, @Param('invoiceId', ParseUUIDPipe) invoiceId: string) {
    const invoice = await this.invoices.get(invoiceId);
    if (invoice.orderId !== id) throw new NotFoundException('Invoice not found');
    return this.invoices.renderHtml(invoice);
  }
}
