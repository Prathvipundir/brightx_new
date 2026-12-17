import { z } from 'zod';

/**
 * Public environment variables, validated once at startup.
 * NEXT_PUBLIC_* values are inlined at build time, so each one must be
 * referenced explicitly (not via a dynamic `process.env[key]`).
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_API_URL: z.url(),
  NEXT_PUBLIC_STOREFRONT_URL: z.url(),
});

export const env = publicEnvSchema.parse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_STOREFRONT_URL: process.env.NEXT_PUBLIC_STOREFRONT_URL,
});
