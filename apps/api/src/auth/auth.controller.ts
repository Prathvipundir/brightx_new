import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  Authenticated,
  CurrentUser,
  Public,
  SkipAudit,
} from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import {
  AuthSessionDto,
  ChangePasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  SessionUserDto,
} from './auth.dto.js';
import { AuthService } from './auth.service.js';
import type { ClientMeta } from './token.service.js';

const meta = (request: Request): ClientMeta => ({
  ip: request.ip,
  userAgent: request.headers['user-agent'],
});

/** 10 attempts per minute per IP on credential endpoints. */
const STRICT = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('Authentication')
@SkipAudit()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(STRICT)
  @Post('register')
  @ApiOperation({ summary: 'Create a customer account and sign in' })
  @ApiCreatedResponse({ type: AuthSessionDto })
  @ApiConflictResponse({ description: 'Email already registered' })
  @ApiTooManyRequestsResponse({ description: 'Rate limited' })
  register(@Body() dto: RegisterDto, @Req() request: Request): Promise<AuthSessionDto> {
    return this.auth.register(dto, meta(request));
  }

  @Public()
  @Throttle(STRICT)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Customer sign-in',
    description: 'Accounts lock for a while after repeated failures (Settings → security).',
  })
  @ApiOkResponse({ type: AuthSessionDto })
  @ApiUnauthorizedResponse({ description: 'Wrong credentials or locked account' })
  login(@Body() dto: LoginDto, @Req() request: Request): Promise<AuthSessionDto> {
    return this.auth.login(dto, 'CUSTOMER', meta(request));
  }

  @Public()
  @Throttle(STRICT)
  @Post('staff/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Staff (admin dashboard) sign-in' })
  @ApiOkResponse({ type: AuthSessionDto })
  @ApiUnauthorizedResponse({ description: 'Wrong credentials or locked account' })
  staffLogin(@Body() dto: LoginDto, @Req() request: Request): Promise<AuthSessionDto> {
    return this.auth.login(dto, 'STAFF', meta(request));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Exchange a refresh token for a new token pair',
    description: 'Refresh tokens are single-use. Re-using an old one ends the whole session family.',
  })
  @ApiOkResponse({ type: AuthSessionDto })
  refresh(@Body() dto: RefreshDto, @Req() request: Request): Promise<AuthSessionDto> {
    return this.auth.refresh(dto.refreshToken, meta(request));
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a refresh token' })
  @ApiNoContentResponse()
  async logout(@Body() dto: RefreshDto): Promise<void> {
    await this.auth.logout(dto.refreshToken);
  }

  @Authenticated()
  @Get('me')
  @ApiOperation({ summary: 'The signed-in user (with role permissions for staff)' })
  @ApiOkResponse({ type: SessionUserDto })
  me(@CurrentUser() user: AuthUser): Promise<SessionUserDto> {
    return this.auth.me(user);
  }

  @Authenticated()
  @Throttle(STRICT)
  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change password and sign out all other sessions' })
  @ApiNoContentResponse()
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
  ): Promise<void> {
    await this.auth.changePassword(user, dto, meta(request));
  }
}
