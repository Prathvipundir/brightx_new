import { ApiProperty } from '@nestjs/swagger';
import type { HealthCheckResponse, HealthStatus, ServiceStatus } from '@brightxstain/shared';

export class ServicesHealthDto {
  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  database!: ServiceStatus;
}

export class HealthCheckResponseDto implements HealthCheckResponse {
  @ApiProperty({ enum: ['ok', 'degraded'], example: 'ok' })
  status!: HealthStatus;

  @ApiProperty({ example: '0.1.0' })
  version!: string;

  @ApiProperty({ example: 'development' })
  environment!: string;

  @ApiProperty({ example: 42 })
  uptimeSeconds!: number;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  timestamp!: string;

  @ApiProperty({ type: ServicesHealthDto })
  services!: ServicesHealthDto;
}
