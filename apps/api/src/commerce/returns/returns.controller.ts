import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditAction, AuditResource, CurrentUser, CustomerOnly, StaffOnly } from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import { CreateReturnDto, ReceiveReturnDto, RejectReturnDto, ReturnNoteDto, ReturnQueryDto } from './returns.dto.js';
import { ReturnsService } from './returns.service.js';

const actor = (user: AuthUser) => ({ id: user.id, name: user.name });

@ApiTags('Returns')
@CustomerOnly()
@Controller('me/returns')
export class MyReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  @ApiOperation({ summary: "The signed-in customer's returns" })
  list(@CurrentUser() user: AuthUser, @Query() query: ReturnQueryDto) {
    return this.returns.customerList(user.customerId!, query);
  }

  @Post()
  @ApiOperation({ summary: 'Request a return for delivered items (within the return window)' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReturnDto) {
    return this.returns.create(user.customerId!, dto);
  }

  @Get(':number')
  @ApiOperation({ summary: 'Return detail with refund status' })
  detail(@CurrentUser() user: AuthUser, @Param('number') number: string) {
    return this.returns.customerDetail(user.customerId!, number);
  }

  @Post(':number/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw a return before it is collected' })
  withdraw(@CurrentUser() user: AuthUser, @Param('number') number: string) {
    return this.returns.withdraw(user.customerId!, number);
  }
}

@ApiTags('Returns')
@AuditResource('returns')
@Controller('returns')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @StaffOnly('returns', 'view')
  @Get()
  @ApiOperation({ summary: 'List returns', description: 'Sort: `createdAt`, `status`, `refundAmount`. Search: return/order number, customer.' })
  list(@Query() query: ReturnQueryDto) {
    return this.returns.list(query);
  }

  @StaffOnly('returns', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Return detail' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.returns.get(id);
  }

  @StaffOnly('returns', 'edit')
  @AuditAction('approve')
  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a return request' })
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReturnNoteDto, @CurrentUser() user: AuthUser) {
    return this.returns.approve(id, dto.note, actor(user));
  }

  @StaffOnly('returns', 'edit')
  @AuditAction('reject')
  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a return request' })
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectReturnDto, @CurrentUser() user: AuthUser) {
    return this.returns.reject(id, dto.reason, actor(user));
  }

  @StaffOnly('returns', 'edit')
  @AuditAction('in-transit')
  @Post(':id/in-transit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark the return pickup as in transit' })
  inTransit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReturnNoteDto, @CurrentUser() user: AuthUser) {
    return this.returns.inTransit(id, dto.note, actor(user));
  }

  @StaffOnly('returns', 'edit')
  @AuditAction('receive')
  @Post(':id/receive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive the goods: restock by condition and refund (unless refund=false)' })
  receive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReceiveReturnDto, @CurrentUser() user: AuthUser) {
    return this.returns.receive(id, dto, actor(user));
  }

  @StaffOnly('refunds', 'create')
  @AuditAction('refund')
  @Post(':id/refund')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refund a received return' })
  refund(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.returns.refund(id, actor(user));
  }

  @StaffOnly('returns', 'edit')
  @AuditAction('close')
  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Close a return' })
  close(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReturnNoteDto, @CurrentUser() user: AuthUser) {
    return this.returns.close(id, dto.note, actor(user));
  }
}
