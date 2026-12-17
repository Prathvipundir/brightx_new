import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.validation.js';
import { SettingsService } from '../configuration/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrdersService } from './orders/orders.service.js';

export interface Job {
  name: string;
  everyMs: number;
  run: () => Promise<unknown>;
}

/**
 * In-process scheduler for housekeeping jobs. Each run takes a Postgres advisory
 * lock, so with several API instances only one executes a job at a time.
 * Disabled with JOBS_ENABLED=false (and always in tests).
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(JobsService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly jobs: Job[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly settings: SettingsService,
    private readonly orders: OrdersService,
  ) {
    this.register({
      name: 'expire-unpaid-orders',
      everyMs: 60_000,
      run: async () => this.orders.expireUnpaid((await this.settings.get('checkout')).reservationMinutes),
    });
  }

  /** Other modules add their jobs here (abandoned carts, integration syncs, ...). */
  register(job: Job): void {
    this.jobs.push(job);
  }

  get enabled(): boolean {
    return this.config.get('JOBS_ENABLED', { infer: true }) && this.config.get('NODE_ENV', { infer: true }) !== 'test';
  }

  onApplicationBootstrap(): void {
    if (!this.enabled) return;
    for (const job of this.jobs) {
      const timer = setInterval(() => void this.runNow(job.name), job.everyMs);
      timer.unref();
      this.timers.push(timer);
    }
    this.logger.log(`Scheduled ${this.jobs.length} background jobs`);
  }

  onApplicationShutdown(): void {
    for (const timer of this.timers) clearInterval(timer);
  }

  list() {
    return this.jobs.map((job) => ({ name: job.name, everyMs: job.everyMs, enabled: this.enabled }));
  }

  /** Runs a job once if no other instance holds its lock. Returns null when skipped. */
  async runNow(name: string): Promise<unknown> {
    const job = this.jobs.find((j) => j.name === name);
    if (!job) return null;
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${`job:${name}`})) AS locked`;
          if (!lock?.locked) return null;
          const result = await job.run();
          if (result) this.logger.log({ job: name, result }, 'Job finished');
          return result;
        },
        { timeout: 5 * 60_000, maxWait: 5_000 },
      );
    } catch (error) {
      this.logger.error({ err: error, job: name }, 'Job failed');
      return null;
    }
  }
}
