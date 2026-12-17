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
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuditAction,
  AuditResource,
  CurrentUser,
  CustomerOnly,
  StaffOnly,
} from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import {
  AdminUpdateCustomerDto,
  CreateAddressDto,
  CreateNoteDto,
  CustomerQueryDto,
  UpdateAddressDto,
  UpdateProfileDto,
} from './customers.dto.js';
import { CustomersService } from './customers.service.js';

@ApiTags('Customers')
@AuditResource('customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @StaffOnly('customers', 'view')
  @Get()
  @ApiOperation({
    summary: 'List customers',
    description: 'Sort fields: `name`, `email`, `createdAt`, `totalSpent`, `ordersCount`, `pointsBalance`. Search: name, email, phone.',
  })
  list(@Query() query: CustomerQueryDto) {
    return this.customers.list(query);
  }

  @StaffOnly('customers', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Customer 360: profile, addresses, notes, recent orders, stats' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.detail(id);
  }

  @StaffOnly('customers', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a customer (blocking signs them out)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminUpdateCustomerDto) {
    return this.customers.adminUpdate(id, dto);
  }

  @StaffOnly('customers', 'view')
  @Get(':id/addresses')
  @ApiOperation({ summary: "A customer's saved addresses" })
  addresses(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.addresses(id);
  }

  @StaffOnly('customers', 'edit')
  @AuditAction('add-note')
  @Post(':id/notes')
  @ApiOperation({ summary: 'Add an internal note' })
  addNote(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateNoteDto, @CurrentUser() user: AuthUser) {
    return this.customers.addNote(id, dto.body, user);
  }

  @StaffOnly('customers', 'edit')
  @Delete(':id/notes/:noteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete an internal note' })
  async deleteNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
  ): Promise<void> {
    await this.customers.deleteNote(id, noteId);
  }
}

@ApiTags('Customers')
@CustomerOnly()
@Controller('me')
export class ProfileController {
  constructor(private readonly customers: CustomersService) {}

  @Get('profile')
  @ApiOperation({ summary: "The signed-in customer's profile" })
  profile(@CurrentUser() user: AuthUser) {
    return this.customers.profile(user.customerId!);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update the signed-in customer profile and preferences' })
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.customers.updateProfile(user.customerId!, dto);
  }
}

@ApiTags('Addresses')
@CustomerOnly()
@Controller('me/addresses')
export class AddressesController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({ summary: 'List saved addresses (default first)' })
  list(@CurrentUser() user: AuthUser) {
    return this.customers.addresses(user.customerId!);
  }

  @Post()
  @ApiOperation({ summary: 'Save an address. The first address becomes the default.' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAddressDto) {
    return this.customers.createAddress(user.customerId!, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an address' })
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAddressDto) {
    return this.customers.updateAddress(user.customerId!, id, dto);
  }

  @Post(':id/default')
  @ApiOperation({ summary: 'Make an address the default' })
  setDefault(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.setDefaultAddress(user.customerId!, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete an address (another becomes default if needed)' })
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.customers.deleteAddress(user.customerId!, id);
  }
}
