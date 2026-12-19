/**
 * Runs before `next build` (npm "prebuild"). The storefront prerenders its brand,
 * category and product pages from the API, so the build cannot succeed unless the
 * API is running and the catalogue is seeded. This check fails fast and says why,
 * instead of Next.js failing later with "We could not reach the store".
 *
 * Env is resolved the way next.config.ts does it: the shell and apps/storefront/.env*
 * first, then the shared root .env for anything still unset.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import nextEnv from '@next/env';

const appDir = process.cwd();
nextEnv.loadEnvConfig(appDir, false, { info() {}, error: console.error });
const rootEnvFile = path.resolve(appDir, '../../.env');
if (existsSync(rootEnvFile)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(rootEnvFile, 'utf8')))) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

const source = process.env.API_INTERNAL_URL ? 'API_INTERNAL_URL' : 'NEXT_PUBLIC_API_URL';
const base = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

function fail(reason) {
  console.error(`
✖ The storefront build needs the API running, with the catalogue seeded.
  ${reason}

  Fix it (from the repository root):
    1. npm run build:api
    2. npm run db:migrate:deploy && npm run db:seed
    3. pm2 start ecosystem.config.cjs --only brightx-api
       check: pm2 status   (must be "online")   and   pm2 logs brightx-api
    4. In .env: API_INTERNAL_URL=http://127.0.0.1:4000/api/v1
    5. curl http://127.0.0.1:4000/api/v1/catalog/brands   (must print a list)
    6. npm run build:web
`);
  process.exit(1);
}

if (!base) fail('Neither API_INTERNAL_URL nor NEXT_PUBLIC_API_URL is set in .env.');

const checks = [
  ['brands', '/catalog/brands'],
  ['categories', '/catalog/categories'],
  ['products', '/catalog/products?pageSize=1'],
];

for (const [label, route] of checks) {
  const url = `${base}${route}`;
  let response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
  } catch (error) {
    const cause = error.cause?.code ?? error.cause?.message ?? error.message;
    fail(`Could not reach ${url} (${cause}). The URL comes from ${source}.`);
  }
  if (!response.ok) fail(`${url} answered HTTP ${response.status}. The URL comes from ${source}.`);
  const body = await response.json().catch(() => null);
  const count = Array.isArray(body) ? body.length : Array.isArray(body?.data) ? body.data.length : 0;
  if (!count) fail(`The API answered but has no ${label}. Run: npm run db:seed (or add ${label} in the admin).`);
}

console.log(`✓ API reachable at ${base} (${source}); brands, categories and products found.`);
