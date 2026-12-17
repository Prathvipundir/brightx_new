import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  async function createController(databaseUp: boolean): Promise<HealthController> {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: PrismaService, useValue: { isHealthy: vi.fn().mockResolvedValue(databaseUp) } },
        { provide: ConfigService, useValue: { get: vi.fn().mockReturnValue('test') } },
      ],
    }).compile();

    return moduleRef.get(HealthController);
  }

  it('reports ok when the database responds', async () => {
    const controller = await createController(true);
    const res = { status: vi.fn() };
    const result = await controller.check(res as unknown as Response);

    expect(result.status).toBe('ok');
    expect(res.status).not.toHaveBeenCalled();
    expect(result.services.database).toBe('up');
    expect(result.environment).toBe('test');
  });

  it('reports degraded when the database is down', async () => {
    const controller = await createController(false);
    const res = { status: vi.fn() };
    const result = await controller.check(res as unknown as Response);

    expect(result.status).toBe('degraded');
    expect(res.status).toHaveBeenCalledWith(503);
    expect(result.services.database).toBe('down');
  });
});
