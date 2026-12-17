import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.validation.js';
import { setupApp, setupSwagger } from './setup-app.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    // Payment webhooks verify signatures over the exact request bytes.
    rawBody: true,
  });
  const logger = app.get(Logger);
  app.useLogger(logger);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  setupApp(app);
  const docsPath = config.get('SWAGGER_ENABLED', { infer: true }) ? setupSwagger(app) : null;

  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);

  const baseUrl = `http://localhost:${port}`;
  logger.log(`API ready at ${baseUrl}/${config.get('API_PREFIX', { infer: true })}/v1`, 'Bootstrap');
  if (docsPath) logger.log(`Swagger docs at ${baseUrl}/${docsPath}`, 'Bootstrap');
}

await bootstrap();
