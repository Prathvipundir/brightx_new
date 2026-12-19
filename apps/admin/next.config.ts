import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { updateInitialEnv } from '@next/env';
import type { NextConfig } from 'next';

const repoRoot = path.resolve(process.cwd(), '../..');

/**
 * Loads the shared root .env. Variables that are already set (shell, or
 * apps/admin/.env.local, which Next.js loads first) take precedence.
 */
function loadRootEnv(): void {
  const file = path.join(repoRoot, '.env');
  if (!existsSync(file)) return;

  const missing = Object.fromEntries(
    Object.entries(parseEnv(readFileSync(file, 'utf8'))).filter(
      ([key]) => process.env[key] === undefined,
    ),
  );
  Object.assign(process.env, missing);
  // Keep the values when Next.js reloads its own .env files in dev.
  updateInitialEnv(missing);
}

loadRootEnv();

/**
 * The admin is served under the path of NEXT_PUBLIC_ADMIN_URL, if it has one:
 * https://example.com/admin -> basePath "/admin"; https://admin.example.com -> "" (root).
 */
function basePathFrom(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  basePath: basePathFrom(process.env.NEXT_PUBLIC_ADMIN_URL),
  // Lets a second build (for example a test run) live beside the dev server's output.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  images: {
    // Product photography is served and resized by the Unsplash (imgix) CDN.
    loader: 'custom',
    loaderFile: './src/lib/image-loader.ts',
    remotePatterns: [new URL('https://images.unsplash.com/**')],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root: repoRoot,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  // The admin dashboard must never be indexed by search engines.
  async headers() {
    return [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }];
  },
};

export default nextConfig;
