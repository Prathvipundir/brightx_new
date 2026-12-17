import { z } from 'zod';

const booleanString = (fallback: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(fallback)
    .transform((value) => value === 'true');

/** Every environment variable the API reads, validated at startup. */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_PREFIX: z.string().min(1).default('api'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
    SWAGGER_ENABLED: booleanString('true'),
    /** Trust X-Forwarded-* headers (set when running behind a load balancer). */
    TRUST_PROXY: booleanString('false'),

    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    /** Human-readable logs (development). Production should log JSON. */
    LOG_PRETTY: booleanString('false'),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    /** Access token lifetime in seconds. */
    JWT_ACCESS_TTL: z.coerce.number().int().min(60).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),

    /** Requests per minute per IP for the whole API; auth routes use a stricter limit. */
    THROTTLE_LIMIT: z.coerce.number().int().min(1).default(300),

    PAYMENT_PROVIDER: z.enum(['mock', 'razorpay']).default('mock'),
    PAYMENT_KEY_ID: z.string().default(''),
    PAYMENT_KEY_SECRET: z.string().default(''),
    PAYMENT_WEBHOOK_SECRET: z.string().default(''),

    /** Encrypts integration credentials at rest (AES-256-GCM). 32+ chars; rotating it requires re-entering credentials. */
    INTEGRATION_ENCRYPTION_KEY: z.string().min(32, 'INTEGRATION_ENCRYPTION_KEY must be at least 32 characters'),
    /** Public base URL of this API (shown as webhook URLs in the admin). */
    API_PUBLIC_URL: z.url().default('http://localhost:4000'),

    /** Background jobs (expire unpaid orders, release stock). Disable on extra replicas. */
    JOBS_ENABLED: booleanString('true'),
  })
  .superRefine((env, ctx) => {
    if (env.PAYMENT_PROVIDER === 'razorpay') {
      for (const key of ['PAYMENT_KEY_ID', 'PAYMENT_KEY_SECRET', 'PAYMENT_WEBHOOK_SECRET'] as const) {
        if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required for razorpay` });
      }
    }
    if (env.NODE_ENV === 'production' && env.PAYMENT_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'The mock payment provider cannot be used in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Used by ConfigModule: fails fast with a readable list of problems. */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
