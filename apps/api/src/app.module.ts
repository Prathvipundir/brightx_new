import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AuditInterceptor } from './audit/audit.interceptor.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { CommerceModule } from './commerce/commerce.module.js';
import { AccessGuard } from './common/auth/access.guard.js';
import { DomainEventsModule } from './common/events/domain-events.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { type Env, validateEnv } from './config/env.validation.js';
import { ConfigurationModule } from './configuration/configuration.module.js';
import { ContentModule } from './content/content.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { HealthModule } from './health/health.module.js';
import { IntegrationsCoreModule, IntegrationsModule } from './integrations/integrations.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { LoyaltyModule } from './loyalty/loyalty.module.js';
import { MarketingModule } from './marketing/marketing.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // App-local overrides first, then the shared root .env.
      envFilePath: ['.env.local', '.env', '../../.env'],
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          // Correlate every log line (and error response) with a request id.
          genReqId: (request, response) => {
            const header = request.headers['x-request-id'];
            const id = typeof header === 'string' && /^[\w-]{8,64}$/.test(header) ? header : randomUUID();
            response.setHeader('x-request-id', id);
            return id;
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.headers["x-cart-token"]',
              'res.headers["set-cookie"]',
              '*.password',
              '*.refreshToken',
              '*.accessToken',
            ],
            censor: '[redacted]',
          },
          customProps: (request) => ({
            userId: (request as { user?: { id: string } }).user?.id,
          }),
          serializers: {
            req: (request: { id: string; method: string; url: string }) => ({
              id: request.id,
              method: request.method,
              url: request.url,
            }),
          },
          autoLogging: { ignore: (request) => request.url?.includes('/health') ?? false },
          transport: config.get('LOG_PRETTY', { infer: true })
            ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l' } }
            : undefined,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: config.get('THROTTLE_LIMIT', { infer: true }) }],
        // Tests hammer the API from one IP.
        skipIf: () => config.get('NODE_ENV', { infer: true }) === 'test',
      }),
    }),
    PrismaModule,
    DomainEventsModule,
    IntegrationsCoreModule,
    AuditModule,
    ConfigurationModule,
    NotificationsModule,
    AuthModule,
    UsersModule,
    CustomersModule,
    CatalogModule,
    InventoryModule,
    LoyaltyModule,
    CommerceModule,
    ContentModule,
    ReportsModule,
    MarketingModule,
    IntegrationsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
