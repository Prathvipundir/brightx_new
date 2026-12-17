export type ServiceStatus = 'up' | 'down';

export type HealthStatus = 'ok' | 'degraded';

export interface HealthCheckResponse {
  status: HealthStatus;
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  services: {
    database: ServiceStatus;
  };
}
