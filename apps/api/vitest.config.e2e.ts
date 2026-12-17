import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

// E2E tests run against a separate database (TEST_DATABASE_URL), never the dev one.
const rootEnv = path.resolve(import.meta.dirname, '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
const devUrl = process.env['DATABASE_URL'] ?? '';
const testUrl = process.env['TEST_DATABASE_URL'] ?? devUrl.replace(/\/([^/?]+)(\?|$)/, '/$1_test$2');
if (!testUrl || testUrl === devUrl) {
  throw new Error('Set TEST_DATABASE_URL to a dedicated test database (it must differ from DATABASE_URL).');
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Suites share one database: run files one after another.
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testUrl,
      PAYMENT_PROVIDER: 'mock',
      PAYMENT_KEY_SECRET: 'e2e-key-secret',
      PAYMENT_WEBHOOK_SECRET: 'e2e-webhook-secret',
      JOBS_ENABLED: 'false',
      LOG_LEVEL: 'warn',
      LOG_PRETTY: 'false',
    },
  },
});
