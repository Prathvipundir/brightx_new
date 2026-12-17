# BrightXstain

E-commerce platform monorepo: customer storefront, admin dashboard, REST API, and the shared packages they use.

> **Status: Phase 1 (project foundation).** Tooling, configuration and a working development environment only. Business modules (catalog, cart, orders, customers…) start in later phases.

## Contents

- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Step-by-step setup](#step-by-step-setup)
- [Running the apps](#running-the-apps)
- [Storefront (NOVA)](#storefront-nova)
- [Environment configuration](#environment-configuration)
- [Database and Prisma](#database-and-prisma)
- [API and Swagger](#api-and-swagger)
- [Code quality](#code-quality)
- [Command reference](#command-reference)
- [Troubleshooting](#troubleshooting)
- [How this repository was created](#how-this-repository-was-created)

## Tech stack

| Area             | Choice                                                         |
| ---------------- | -------------------------------------------------------------- |
| Monorepo         | npm workspaces + [Turborepo](https://turborepo.com) 2          |
| Language         | TypeScript 6.0, strict mode everywhere (`tsconfig.base.json`)  |
| Storefront/Admin | Next.js 16 (App Router, Turbopack, Cache Components), React 19 |
| Styling          | Tailwind CSS 4                                                 |
| API              | NestJS 12 (ESM), Express, `@nestjs/config`, `@nestjs/swagger`  |
| Database         | PostgreSQL 18 (Docker), Prisma 7 with the `pg` driver adapter  |
| Validation       | zod 4 (environment variables), class-validator (request DTOs)  |
| Testing          | Vitest 5 + Supertest                                           |
| Code quality     | ESLint 9 (typescript-eslint, eslint-config-next), Prettier 3   |
| Local infra      | Docker Compose (PostgreSQL; optional pgAdmin)                  |

## Repository layout

```
BrightXstain/
├── apps/
│   ├── storefront/          # Customer storefront: Next.js, port 3000
│   ├── admin/               # Admin dashboard: Next.js, port 3001
│   └── api/                 # REST API: NestJS, port 4000 (Swagger at /api/docs)
│       ├── src/config/      #   environment schema (zod), validated at startup
│       ├── src/prisma/      #   PrismaService (global module)
│       ├── src/health/      #   GET /api/v1/health
│       └── test/            #   e2e tests
├── packages/
│   ├── shared/              # @brightxstain/shared: types, constants, utilities
│   └── database/            # @brightxstain/database: Prisma schema, migrations, client
│       ├── prisma/schema.prisma
│       ├── prisma/migrations/
│       ├── prisma/seed.ts
│       └── prisma.config.ts
├── docker-compose.yml       # PostgreSQL (+ pgAdmin under the "tools" profile)
├── .env.example             # every environment variable, documented
├── turbo.json               # task pipeline (build order, caching)
├── tsconfig.base.json       # shared strict TypeScript settings
├── eslint.config.mjs        # ESLint for the API and packages
└── .prettierrc.json         # Prettier for the whole repo
```

**How the pieces connect**

- `apps/*` import `@brightxstain/shared`; the API also imports `@brightxstain/database`.
- Both packages compile to `dist/` (ESM + `.d.ts`). Turborepo builds them before any app task that needs them (`dependsOn: ["^build"]`), so you never build them by hand.
- The database package's `build` runs `prisma generate` first, so the Prisma client always matches the schema.

## Prerequisites

| Tool           | Version                         | Check                    |
| -------------- | ------------------------------- | ------------------------ |
| Node.js        | **22.22+ or 24 LTS** (see note) | `node -v`                |
| npm            | 10+                             | `npm -v`                 |
| Docker Desktop | with Compose v2+, **running**   | `docker compose version` |
| Git            | any recent version              | `git --version`          |

> **Node version note:** everything runs on Node 22.12+, but the NestJS CLI's dependency `@angular-devkit/core` declares `^22.22.3 || ^24.15.0`, so older 22.x versions print an `EBADENGINE` warning during `npm install`. The warning is harmless; upgrade Node to silence it.

## Quick start

```bash
cp .env.example .env     # 1. create your local environment file
npm run setup            # 2. install deps, start Postgres, run migrations, build packages
npm run db:seed          # 3. (optional) insert sample settings
npm run dev              # 4. start storefront, admin and API together
```

Then open:

| App          | URL                                 |
| ------------ | ----------------------------------- |
| Storefront   | http://localhost:3000               |
| Admin        | http://localhost:3001               |
| API health   | http://localhost:4000/api/v1/health |
| Swagger UI   | http://localhost:4000/api/docs      |
| OpenAPI JSON | http://localhost:4000/api/docs-json |

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

## Step-by-step setup

`npm run setup` runs the steps below. Run them one at a time if you want to see each stage.

```bash
# 1. Environment file (one file at the repo root, read by every app and by Docker Compose)
cp .env.example .env

# 2. Install dependencies for all workspaces (creates node_modules/ and package-lock.json)
npm install

# 3. Start PostgreSQL in Docker and wait until it reports healthy
npm run docker:up            # = docker compose up -d --wait

# 4. Apply the database migrations
npm run db:migrate:deploy    # = prisma migrate deploy

# 5. Build the shared packages (generates the Prisma client, compiles to dist/)
npm run build:packages

# 6. Optional: seed the database
npm run db:seed

# 7. Start everything
npm run dev
```

## Running the apps

| Command                  | What it does                                                      |
| ------------------------ | ----------------------------------------------------------------- |
| `npm run dev`            | Starts all three apps in watch mode (packages rebuild on change). |
| `npm run dev:storefront` | Storefront only (plus the packages it depends on).                |
| `npm run dev:admin`      | Admin dashboard only.                                             |
| `npm run dev:api`        | API only.                                                         |
| `npm run build`          | Production build of every workspace.                              |
| `npm run start`          | Runs the production builds (run `npm run build` first).           |

Run a script in one workspace with npm's `-w` flag:

```bash
npm run test:e2e -w @brightxstain/api
npm run lint -w @brightxstain/storefront
```

Add a dependency to one workspace:

```bash
npm install <package> -w @brightxstain/api
npm install -D <package> -w @brightxstain/storefront
```

## Storefront (NOVA)

The customer storefront (`apps/storefront`, http://localhost:3000) is a complete demo shop for a fictional brand, **NOVA**. It isn't connected to the API yet: the catalogue, accounts and orders are demo data, and the cart, wishlist, sign-in, addresses, orders, returns and points are kept in the browser's `localStorage` (key `nova-store`). Clear site data to reset everything.

### Demo data

| What                        | Value                                                                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Demo account                | `ananya.kapoor@example.com` / `nova2026` (loads 6 orders, 2 addresses and 2,019 points). The login page also has a "Use the demo account" button. |
| One-time code (OTP sign-in) | `246810`                                                                                                                                          |
| Coupons                     | `WELCOME10` (10% off), `NOVA500` (₹500 off orders over ₹4,999), `FREESHIP` (free shipping)                                                        |
| Track order                 | `NV-238417` with the demo email                                                                                                                   |
| PIN codes                   | Metro codes (e.g. `400050`, `560001`) deliver in 2 days; codes starting with `9` are not serviceable                                              |

Any other email with a password of 6+ characters also signs in, as a new, empty account.

### Pages

| Area             | Routes                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Shop             | `/`, `/products`, `/category/[slug]`, `/brands`, `/brands/[slug]`, `/products/[slug]`, `/search?q=`                                        |
| Bag and checkout | `/wishlist`, `/cart`, `/checkout`, `/checkout/success`                                                                                     |
| Account          | `/login`, `/register`, `/account`, `/account/orders`, `/account/orders/[id]`, `/account/addresses`, `/account/profile`, `/account/rewards` |
| Customer care    | `/track-order`, `/returns`, `/contact`, `/faq`, `/about`, `/privacy`, `/terms`                                                             |

### Where things live

| Path                                                    | Contents                                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------------------- |
| `src/app/globals.css`                                   | Design tokens (`@theme`): colours, type scale, easing, animations           |
| `src/components/ui`                                     | Primitives: buttons, form fields, modal, accordion, tabs, toasts, skeletons |
| `src/components/{layout,product,commerce,account,home}` | Header, search, cart drawer, footer, product cards and gallery, order UI    |
| `src/lib/data`                                          | Demo catalogue, editorial content, demo account and orders                  |
| `src/lib/store.ts`                                      | Client state (Zustand, persisted) and cart totals                           |
| `src/lib/images.ts`, `src/lib/image-loader.ts`          | Unsplash photo IDs and the `next/image` loader that sizes and crops them    |

Product photos come from Unsplash (`images.unsplash.com`), so they need an internet connection. All brand names are fictional.

## Environment configuration

One `.env` file at the repository root drives everything. `.env.example` lists and documents every variable. Copy it and change values as needed. `.env` is git-ignored.

| Consumer        | How it loads the root `.env`                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Docker Compose  | Reads `.env` from the project directory automatically.                                                                                                                                                                         |
| API (NestJS)    | `ConfigModule` with `envFilePath: ['.env.local', '.env', '../../.env']`, validated by a zod schema (`apps/api/src/config/env.validation.ts`). The API refuses to start with a readable error if a value is missing or invalid. |
| Next.js apps    | `next.config.ts` merges the root `.env` into `process.env`. Public values are validated in `src/env.ts` (zod).                                                                                                                 |
| Prisma CLI/seed | `prisma.config.ts` and `prisma/seed.ts` load the root `.env` with dotenv.                                                                                                                                                      |

**Precedence:** shell environment > app-local `.env.local` (e.g. `apps/admin/.env.local`) > root `.env`.

**Next.js rule:** only variables prefixed `NEXT_PUBLIC_` reach the browser, and they are inlined at **build** time, so rebuild after you change one.

Key variables:

| Variable              | Used by     | Default                                                                            |
| --------------------- | ----------- | ---------------------------------------------------------------------------------- |
| `DATABASE_URL`        | API, Prisma | `postgresql://brightxstain:brightxstain@localhost:5432/brightxstain?schema=public` |
| `POSTGRES_*`          | Docker      | user/password/db `brightxstain`, port `5432`                                       |
| `API_PORT`            | API         | `4000`                                                                             |
| `API_PREFIX`          | API         | `api` (routes become `/api/v1/...`)                                                |
| `CORS_ORIGINS`        | API         | `http://localhost:3000,http://localhost:3001`                                      |
| `SWAGGER_ENABLED`     | API         | `true`                                                                             |
| `NEXT_PUBLIC_API_URL` | Next apps   | `http://localhost:4000/api/v1`                                                     |

The Next.js ports (3000 and 3001) are set in each app's `package.json` scripts.

## Database and Prisma

PostgreSQL runs in Docker. Data persists in the `postgres-data` named volume.

```bash
npm run docker:up        # start Postgres (waits for the healthcheck)
npm run docker:down      # stop containers (data is kept)
npm run docker:logs      # follow container logs
npm run docker:reset     # stop AND delete all data volumes (destructive)

# Optional pgAdmin at http://localhost:5050 (login: PGADMIN_EMAIL / PGADMIN_PASSWORD from .env)
docker compose --profile tools up -d
```

In pgAdmin, register a server with host `postgres`, port `5432` and the `POSTGRES_*` credentials.

Prisma commands (run from the repo root):

| Command                     | What it does                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run db:migrate`        | After editing `schema.prisma`: create and apply a new migration. Prompts for a name; or `npm run db:migrate -- --name add_products`. |
| `npm run db:generate`       | Regenerate the Prisma client (also runs automatically on build).                                                                     |
| `npm run db:migrate:deploy` | Apply pending migrations without prompting (CI/production).                                                                          |
| `npm run db:seed`           | Run `packages/database/prisma/seed.ts`.                                                                                              |
| `npm run db:studio`         | Open Prisma Studio to browse data.                                                                                                   |
| `npm run db:reset`          | Drop the database, re-apply all migrations, re-seed (destructive).                                                                   |

**Prisma 7 specifics in this repo**

- The connection URL lives in `packages/database/prisma.config.ts`, not in `schema.prisma`.
- The client uses the `prisma-client` generator and is written to `packages/database/src/generated/prisma` (git-ignored).
- Queries go through the `@prisma/adapter-pg` driver adapter. Use `createPrismaClient(url)` for scripts. The API extends `PrismaClient` in `PrismaService`.
- `prisma migrate dev` no longer runs `generate` for you. The `build` and `typecheck` scripts do it.

The only table so far is `app_settings`, a key/value store that proves the migrate → generate → query pipeline. Business models arrive in later phases.

## API and Swagger

- Global prefix plus URI versioning: every route is `/api/v1/...`.
- **Swagger UI:** http://localhost:4000/api/docs. **OpenAPI JSON:** http://localhost:4000/api/docs-json.
- The `@nestjs/swagger` CLI plugin (in `nest-cli.json`) documents DTO properties and reads JSDoc comments automatically.
- A global `ValidationPipe` (whitelist, forbid unknown fields, transform) applies to every request DTO.
- CORS allows the origins in `CORS_ORIGINS`.
- `GET /api/v1/health` reports API and database status. It returns `"status": "degraded"` and `"database": "down"` when Postgres is unreachable, and the API still boots without a database.
- Set `SWAGGER_ENABLED=false` to turn the docs off (for example in production).

Adding a module later:

```bash
cd apps/api
npx nest g resource catalog --no-spec   # or: nest g module|controller|service <name>
```

Nest 12 is ESM: relative imports end in `.js`, and tests use `vi.fn()`.

## Code quality

| Command                                 | What it does                                                            |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `npm run lint`                          | ESLint in every workspace.                                              |
| `npm run lint:fix`                      | ESLint with auto-fix.                                                   |
| `npm run typecheck`                     | `tsc --noEmit` in every workspace (Next apps run `next typegen` first). |
| `npm run format`                        | Prettier: rewrite all files.                                            |
| `npm run format:check`                  | Prettier: check only (for CI).                                          |
| `npm run test`                          | Unit tests (Vitest) in every workspace.                                 |
| `npm run test:e2e -w @brightxstain/api` | API end-to-end tests against the real database (start Postgres first).  |

- **TypeScript:** `strict` plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns` and `noFallthroughCasesInSwitch` (`tsconfig.base.json`). Every workspace extends it.
- **ESLint:** the root `eslint.config.mjs` (type-aware typescript-eslint rules) covers the API and packages. Each Next.js app has its own `eslint.config.mjs` using `eslint-config-next`. All configs end with `eslint-config-prettier`, so formatting is left to Prettier.
- **Prettier:** single quotes, trailing commas, 100-column lines, LF line endings, Tailwind class sorting (`prettier-plugin-tailwindcss`).
- **Turborepo** caches `build`, `lint`, `typecheck` and `test` results. Unchanged workspaces replay instantly.

## Command reference

All commands run from the repository root.

```bash
# Setup
cp .env.example .env
npm install
npm run setup                 # install + docker:up + db:migrate:deploy + build:packages

# Development
npm run dev                   # all apps
npm run dev:storefront        # http://localhost:3000
npm run dev:admin             # http://localhost:3001
npm run dev:api               # http://localhost:4000 (docs: /api/docs)

# Build and run production
npm run build
npm run build:packages        # only packages/shared and packages/database
npm run start

# Docker
npm run docker:up
npm run docker:down
npm run docker:logs
npm run docker:reset          # deletes database data
docker compose --profile tools up -d   # + pgAdmin on :5050

# Database
npm run db:generate
npm run db:migrate            # npm run db:migrate -- --name <migration_name>
npm run db:migrate:deploy
npm run db:seed
npm run db:studio
npm run db:reset              # deletes database data

# Quality
npm run lint
npm run lint:fix
npm run typecheck
npm run test
npm run test:e2e -w @brightxstain/api
npm run format
npm run format:check

# Housekeeping
npm run clean                 # remove build output, caches and node_modules
```

## Troubleshooting

| Symptom                                             | Fix                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `failed to connect to the docker API`               | Docker Desktop is not running. Start it and retry `npm run docker:up`.                                                         |
| Port 5432, 3000, 3001 or 4000 already in use        | Change `POSTGRES_PORT` / `API_PORT` in `.env` (and `DATABASE_URL` to match), or the `--port` in the Next app's `package.json`. |
| API exits with `Invalid environment configuration`  | A variable in `.env` is missing or malformed. The message names it. Compare with `.env.example`.                               |
| `Cannot find module './generated/prisma/client.js'` | Run `npm run db:generate` (or any build).                                                                                      |
| Health shows `"database": "down"`                   | Postgres is not running or `DATABASE_URL` is wrong. Check with `npm run docker:up` and `docker compose ps`.                    |
| A `NEXT_PUBLIC_*` change doesn't show up            | Restart `npm run dev`, or rebuild for production; these values are inlined at build time.                                      |
| Next.js warns "Slow filesystem detected"            | Usually Windows Defender scanning the repo. Add the folder to Defender exclusions to speed up dev builds.                      |
| `EBADENGINE` warning for `@angular-devkit/core`     | Harmless; upgrade to Node 22.22+ or 24 LTS to silence it.                                                                      |

**Known advisories (dev tooling only):** `npm audit` currently reports issues in `effect` (pulled in by the Prisma CLI) and `minimatch` (inside `@nestjs/cli`). Both are build-time tools that never ship in the runtime apps. Don't run `npm audit fix --force`: it downgrades Prisma and the Nest CLI to incompatible major versions. Update those packages normally when fixed releases ship.

**Pinned versions:** `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express` and `@nestjs/testing` are pinned to `12.7.0`, because the 12.7.1 tarballs weren't downloadable from the npm registry when this setup was made. Relax them to `^12.7.0` later. The repo stays on ESLint 9 because `eslint-config-next`'s plugins don't support ESLint 10 yet.

## How this repository was created

For reference, the apps were generated with the official CLIs and then fitted into the workspace layout above:

```bash
npx @nestjs/cli@12 new api --skip-git --skip-install --package-manager npm --strict
npx create-next-app@16.5.2 storefront --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --skip-install --disable-git
npx create-next-app@16.5.2 admin      --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --skip-install --disable-git
npx prisma@7.10.1 init --datasource-provider postgresql   # in packages/database
```

Changes made afterwards:

- Workspace package names (`@brightxstain/*`).
- Shared strict tsconfig, ESLint and Prettier configs.
- Root `.env` loading, with validation.
- Removed generated extras: the NestJS Observe telemetry module, oxlint, and the agent-skill folders.
- Health module and Swagger setup.
