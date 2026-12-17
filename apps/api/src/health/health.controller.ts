import { Controller, Get, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public, SkipAudit } from '../common/auth/auth.decorators.js';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { HealthCheckResponseDto } from './health.dto.js';

const API_VERSION_STRING = process.env['npm_package_version'] ?? '0.1.0';

@ApiTags('Health')
@Public()
@SkipThrottle()
@SkipAudit()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe: the process is up (no dependencies checked)' })
  live() {
    return { status: 'ok' };
  }

  @Get()
  @ApiOperation({ summary: 'Readiness: API and database status. Responds 503 when the database is down.' })
  @ApiOkResponse({ type: HealthCheckResponseDto })
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthCheckResponseDto> {
    const databaseUp = await this.prisma.isHealthy();
    if (!databaseUp) res.status(503);

    return {
      status: databaseUp ? 'ok' : 'degraded',
      version: API_VERSION_STRING,
      environment: this.config.get('NODE_ENV', { infer: true }),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      services: { database: databaseUp ? 'up' : 'down' },
    };
  }
}
