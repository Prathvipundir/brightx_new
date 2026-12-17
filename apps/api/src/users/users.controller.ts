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
import { MODULE_PERMISSIONS, PERMISSION_ACTIONS } from '@brightxstain/database';
import { AuditAction, AuditResource, CurrentUser, StaffOnly } from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import {
  CreateRoleDto,
  CreateStaffUserDto,
  StaffUserQueryDto,
  UpdateRoleDto,
  UpdateStaffUserDto,
} from './users.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@AuditResource('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @StaffOnly('users', 'view')
  @Get()
  @ApiOperation({ summary: 'List staff users', description: 'Sort fields: `name`, `email`, `createdAt`, `lastLoginAt`, `status`.' })
  list(@Query() query: StaffUserQueryDto) {
    return this.users.list(query);
  }

  @StaffOnly('users', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Get a staff user' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.get(id);
  }

  @StaffOnly('users', 'create')
  @Post()
  @ApiOperation({ summary: 'Invite a staff user', description: 'Returns `temporaryPassword` once when no password is supplied.' })
  create(@Body() dto: CreateStaffUserDto) {
    return this.users.create(dto);
  }

  @StaffOnly('users', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a staff user (role, status, profile)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStaffUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.update(id, dto, actor);
  }

  @StaffOnly('users', 'edit')
  @AuditAction('reset-password')
  @Post(':id/reset-password')
  @ApiOperation({ summary: 'Generate a temporary password and sign the user out everywhere' })
  resetPassword(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.resetPassword(id);
  }

  @StaffOnly('users', 'delete')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete a staff user' })
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthUser): Promise<void> {
    await this.users.remove(id, actor);
  }
}

@ApiTags('Roles')
@AuditResource('roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly users: UsersService) {}

  @StaffOnly()
  @Get('permissions')
  @ApiOperation({ summary: 'The permission catalogue: modules and actions' })
  catalogue() {
    return { modules: MODULE_PERMISSIONS, actions: PERMISSION_ACTIONS };
  }

  @StaffOnly('roles', 'view')
  @Get()
  @ApiOperation({ summary: 'List roles with user counts' })
  list() {
    return this.users.listRoles();
  }

  @StaffOnly('roles', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Get a role' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.getRole(id);
  }

  @StaffOnly('roles', 'create')
  @Post()
  @ApiOperation({ summary: 'Create a role' })
  create(@Body() dto: CreateRoleDto) {
    return this.users.createRole(dto);
  }

  @StaffOnly('roles', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a role (system roles are read-only)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleDto) {
    return this.users.updateRole(id, dto);
  }

  @StaffOnly('roles', 'delete')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete a role with no users' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.users.removeRole(id);
  }
}
