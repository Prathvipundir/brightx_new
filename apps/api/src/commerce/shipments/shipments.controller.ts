import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditAction, AuditResource, CurrentUser, StaffOnly } from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import {
  CreateCarrierDto,
  CreateShipmentDto,
  ShipmentEventDto,
  ShipmentQueryDto,
  UpdateCarrierDto,
} from './shipments.dto.js';
import { ShipmentsService } from './shipments.service.js';

@ApiTags('Shipments')
@AuditResource('shipments')
@Controller()
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @StaffOnly('shipments', 'view')
  @Get('shipments')
  @ApiOperation({ summary: 'List shipments', description: 'Sort: `createdAt`, `status`, `eta`, `deliveredAt`. Search: AWB, order number, email.' })
  list(@Query() query: ShipmentQueryDto) {
    return this.shipments.list(query);
  }

  @StaffOnly('shipments', 'view')
  @Get('shipments/:id')
  @ApiOperation({ summary: 'Shipment with contents and tracking events' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.shipments.get(id);
  }

  @StaffOnly('shipments', 'view')
  @Get('orders/:orderId/fulfilment')
  @ApiOperation({ summary: 'Units still to ship, grouped by the warehouse holding them' })
  pending(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.shipments.pending(orderId);
  }

  @StaffOnly('shipments', 'create')
  @AuditAction('dispatch')
  @Post('orders/:orderId/shipments')
  @ApiOperation({
    summary: 'Dispatch a parcel (full or partial fulfilment)',
    description: 'Commits reserved stock, issues the tax invoice on first dispatch and moves the order to shipped / partially shipped.',
  })
  create(@Param('orderId', ParseUUIDPipe) orderId: string, @Body() dto: CreateShipmentDto, @CurrentUser() user: AuthUser) {
    return this.shipments.create(orderId, dto, { id: user.id, name: user.name });
  }

  @StaffOnly('shipments', 'edit')
  @AuditAction('tracking-event')
  @Post('shipments/:id/events')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record a tracking update',
    description: 'DELIVERED on the last parcel completes the order (COD captured, points awarded). RTO restocks the parcel and refunds prepaid orders.',
  })
  event(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ShipmentEventDto, @CurrentUser() user: AuthUser) {
    return this.shipments.addEvent(id, dto, { id: user.id, name: user.name });
  }

  @StaffOnly('shipments', 'view')
  @Get('carriers')
  @ApiOperation({ summary: 'List carriers' })
  carriers() {
    return this.shipments.carriers();
  }

  @StaffOnly('shipments', 'create')
  @Post('carriers')
  @ApiOperation({ summary: 'Add a carrier' })
  createCarrier(@Body() dto: CreateCarrierDto) {
    return this.shipments.createCarrier(dto);
  }

  @StaffOnly('shipments', 'edit')
  @Patch('carriers/:id')
  @ApiOperation({ summary: 'Update a carrier' })
  updateCarrier(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCarrierDto) {
    return this.shipments.updateCarrier(id, dto);
  }

  @StaffOnly('shipments', 'delete')
  @Delete('carriers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unused carrier' })
  removeCarrier(@Param('id', ParseUUIDPipe) id: string) {
    return this.shipments.removeCarrier(id);
  }
}
