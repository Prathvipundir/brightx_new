import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { RoleCacheService } from '../common/auth/role-cache.service.js';
import type { Env } from '../config/env.validation.js';
import { LoyaltyModule } from '../loyalty/loyalty.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { TokenService } from './token.service.js';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_ACCESS_SECRET', { infer: true }),
        signOptions: { issuer: 'brightxstain-api', audience: 'brightxstain' },
        verifyOptions: { issuer: 'brightxstain-api', audience: 'brightxstain' },
      }),
    }),
    LoyaltyModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, TokenService, RoleCacheService],
  exports: [JwtModule, TokenService, RoleCacheService],
})
export class AuthModule {}
