# BrightXstain — Deployment Guide (Ubuntu Linux Server)

This guide walks through deploying the **BrightXstain** e-commerce platform on a fresh
**Ubuntu 22.04 / 24.04 LTS** server. It assumes **PostgreSQL is already installed** on the
server and running.

The project is a **Turborepo monorepo** with three runnable apps and two shared packages:

| Workspace                   | What it is            | Tech       | Default port | Public base path |
| --------------------------- | --------------------- | ---------- | ------------ | ---------------- |
| `apps/api`                  | REST API              | NestJS     | `4000`       | `/api/v1`        |
| `apps/storefront`           | Customer storefront   | Next.js 16 | `3000`       | `/`              |
| `apps/admin`                | Admin dashboard       | Next.js 16 | `3001`       | `/`              |
| `packages/database`         | Prisma schema/client  | Prisma 7   | —            | —                |
| `packages/shared`           | Shared types/utils    | TypeScript | —            | —                |

**Everything reads one shared `.env` file at the repository root** — the API, both Next.js
apps, and Prisma all load it.

> ⚠️ **Important:** The `NEXT_PUBLIC_*` values are **baked into the frontend at build time**.
> You must set the correct public URLs in `.env` **before** running `npm run build`. Changing
> them later means rebuilding the frontend.

---

## Target architecture

A typical single-server layout, with Apache terminating TLS and reverse-proxying to the three
Node processes:

```
                 ┌─────────────────────────────────────────────────┐
  Internet  ──▶  │  Apache (:80 / :443, TLS)                       │
                 │    procurewisepro.com        ─▶ storefront :3000│
                 │    admin.procurewisepro.com  ─▶ admin      :3001│
                 │    api.procurewisepro.com    ─▶ api        :4000│
                 └─────────────────────────────────────────────────┘
                              │
                              ▼
                    PostgreSQL (localhost:5432)
```

Replace the example domains with your own. If you don't have subdomains, see
[Path-based routing](#option-b-path-based-single-domain) for a single-domain alternative.

---

## 1. Prerequisites & system packages

Log in to the server as a user with `sudo`. Update and install the basics:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl build-essential ca-certificates apache2
```

### Install Node.js 22 LTS

The project requires **Node.js ≥ 22.12.0** and **npm ≥ 10** (see `.nvmrc` → `22`).
Install Node 22 from NodeSource:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

node -v     # should print v22.x (>= 22.12.0)
npm -v      # should print 10.x or newer
```

### Install PM2 (process manager)

PM2 keeps the three Node apps running, restarts them on crash, and starts them on boot.

```bash
sudo npm install -g pm2
```

> **Docker is not required for production.** The repo's `docker-compose.yml` only provides a
> PostgreSQL container for local development. Since PostgreSQL is already installed on this
> server, we use it directly.

---

## 2. Configure PostgreSQL

The database **server** is installed, but we still need a database and a dedicated user.
Create them (choose a strong password):

```bash
sudo -u postgres psql
```

In the `psql` prompt:

```sql
CREATE USER brightxstain WITH PASSWORD 'CHANGE_ME_STRONG_PASSWORD';
CREATE DATABASE brightxstain OWNER brightxstain;
GRANT ALL PRIVILEGES ON DATABASE brightxstain TO brightxstain;
\q
```

Verify you can connect with the new user:

```bash
psql "postgresql://brightxstain:CHANGE_ME_STRONG_PASSWORD@localhost:5432/brightxstain" -c '\conninfo'
```

If this fails with an authentication error, ensure `md5`/`scram-sha-256` auth is allowed for
local TCP connections in `/etc/postgresql/<version>/main/pg_hba.conf` (a line such as
`host all all 127.0.0.1/32 scram-sha-256`), then `sudo systemctl restart postgresql`.

The Prisma migrations create all tables — you do **not** need to create any schema manually.

---

## 3. Get the code onto the server

Create a deploy location and put the project there. Pick **one** of the following.

**Option A — clone from Git (recommended):**

```bash
sudo mkdir -p /var/www
sudo chown "$USER":"$USER" /var/www
cd /var/www
git clone <YOUR_REPO_URL> brightxnew
cd brightxnew
git checkout new_brightxstain      # or main, whichever branch you deploy
```

**Option B — upload the archive** (if you copied `brightxstain.zip` to the server):

```bash
sudo mkdir -p /var/www && sudo chown "$USER":"$USER" /var/www
cd /var/www
unzip ~/brightxnew.zip -d brightxnew
cd brightxnew
```

> Do **not** copy `node_modules` from your Windows machine — native modules (Prisma, etc.)
> differ per platform. Always run a fresh `npm install` on the server (step 5).

The rest of this guide assumes the project lives at **`/var/www/brightxnew`**.

---

## 4. Create the production `.env`

There is **one** `.env` at the repository root. Start from the example and edit it:

```bash
cd /var/www/brightxnew
cp .env.example .env
```

Generate the two required secrets:

```bash
# JWT_ACCESS_SECRET (>= 32 chars)
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# INTEGRATION_ENCRYPTION_KEY (>= 32 chars)
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Now edit `.env` (`nano .env`). A production example — **replace domains, passwords and
secrets with your own**:

```dotenv
# --- General ----------------------------------------------------------------
NODE_ENV=production

# --- PostgreSQL -------------------------------------------------------------
# Must match the user/database created in step 2.
DATABASE_URL=postgresql://brightxstain:CHANGE_ME_STRONG_PASSWORD@localhost:5432/brightxstain?schema=public

# --- API (NestJS) -----------------------------------------------------------
API_PORT=4000
API_PREFIX=api
# Public origins allowed by CORS — your storefront and admin URLs (comma-separated, no trailing slash).
CORS_ORIGINS=https://procurewisepro.com,https://admin.procurewisepro.com
# Turn Swagger docs OFF in production.
SWAGGER_ENABLED=false
# Behind Apache: trust X-Forwarded-* headers so client IPs / rate limiting are correct.
TRUST_PROXY=true

# Logs: JSON (not pretty) in production.
LOG_LEVEL=info
LOG_PRETTY=false

# --- Auth -------------------------------------------------------------------
JWT_ACCESS_SECRET=PASTE_THE_48_BYTE_SECRET_HERE
JWT_ACCESS_TTL=900
REFRESH_TOKEN_TTL_DAYS=30
THROTTLE_LIMIT=300

# --- Payments ---------------------------------------------------------------
# In production the "mock" provider is REJECTED. Use razorpay with real keys.
PAYMENT_PROVIDER=razorpay
PAYMENT_KEY_ID=your_razorpay_key_id
PAYMENT_KEY_SECRET=your_razorpay_key_secret
PAYMENT_WEBHOOK_SECRET=your_razorpay_webhook_secret

# Run background jobs on exactly ONE instance.
JOBS_ENABLED=true

# --- Integrations -----------------------------------------------------------
INTEGRATION_ENCRYPTION_KEY=PASTE_THE_32_BYTE_KEY_HERE
# Public URL of the API (used to display webhook URLs in Admin → Integrations).
API_PUBLIC_URL=https://api.procurewisepro.com

# --- Database seed (only used by `npm run db:seed`) -------------------------
SEED_ADMIN_EMAIL=admin@procurewisepro.com
SEED_ADMIN_PASSWORD=ChangeThisStrongAdminPassword
SEED_CUSTOMER_PASSWORD=ChangeThisTtoo

# --- Frontend public URLs (BAKED IN AT BUILD TIME) --------------------------
NEXT_PUBLIC_STOREFRONT_URL=https://procurewisepro.com
NEXT_PUBLIC_ADMIN_URL=https://admin.procurewisepro.com
# Must include the API prefix + version. This is what the browser calls.
NEXT_PUBLIC_API_URL=https://api.procurewisepro.com/api/v1
# What the Next.js servers call (build + server rendering): the local API, so the
# storefront build works before DNS / Apache / HTTPS are set up.
API_INTERNAL_URL=http://127.0.0.1:4000/api/v1
```

### Key rules to get right

- **`NODE_ENV=production`** forbids `PAYMENT_PROVIDER=mock`. If you only want to run the site
  without real payments for now, you can leave `NODE_ENV=development` and keep
  `PAYMENT_PROVIDER=mock` — but for a real deployment use `razorpay` with valid keys.
- **`NEXT_PUBLIC_API_URL`** must end in `/api/v1` and point at the **public** API URL that the
  browser can reach (not `localhost`).
- **`CORS_ORIGINS`** must list the exact public origins of the storefront and admin (scheme +
  host, no trailing slash), or the browser will block API calls.
- **`TRUST_PROXY=true`** because requests arrive through Apache.
- **`API_INTERNAL_URL`** must point at the API on this machine (`http://127.0.0.1:4000/api/v1`).
  The storefront build reads brands, categories and products from it (see step 6).
- Lock down the file: `chmod 600 .env`.

> If you are **not** using subdomains, see [Option B](#option-b-path-based-single-domain)
> and set the `NEXT_PUBLIC_*` / `CORS_ORIGINS` values to the path-based URLs instead.

---

## 5. Install dependencies

From the repository root (this installs for every workspace):

```bash
cd /var/www/brightxnew
npm install
```

---

## 6. Build order (read this first)

> ⚠️ **Do not run a plain `npm run build` on a fresh server.** The storefront prerenders its
> brand, category and product pages at build time, so it **reads them from the running API**.
> With no API running, the build fails with
> `ApiError: We could not reach the store` / `Failed to collect page data for /brands/[slug]`.
> The database must also hold at least one brand, category and product: with Cache
> Components, Next.js refuses an empty `generateStaticParams`.

So the order is: **build the API → migrate + seed the database → start the API → build the
storefront and admin.**

```bash
cd /var/www/brightxnew

# 6a. Build the shared packages, the Prisma client and the API (not the frontends yet).
npm run build:api

# 6b. Create the tables (non-interactive, safe for production).
npm run db:migrate:deploy

# 6c. Seed the catalogue, content and admin user (uses the SEED_* values from .env).
#     Required on the FIRST deploy: the storefront build needs products to exist.
npm run db:seed
```

> ⚠️ **Never** run `npm run db:reset` on production — it **drops all data**. Use it only on
> throwaway environments.

---

## 7. Start the API

Create the PM2 ecosystem file (it is used again in step 8):

```bash
nano /var/www/brightxnew/ecosystem.config.cjs
```

Paste:

```js
// PM2 process definitions for BrightXstain (production).
// Each app reads the shared root .env automatically.
const path = require('node:path');
const ROOT = __dirname;

module.exports = {
  apps: [
    {
      name: 'brightx-api',
      cwd: path.join(ROOT, 'apps/api'),
      script: 'dist/main.js',
      env: { NODE_ENV: 'production' },
      instances: 1,
      autorestart: true,
      max_memory_restart: '512M',
    },
    {
      name: 'brightx-storefront',
      cwd: path.join(ROOT, 'apps/storefront'),
      script: 'node_modules/next/dist/bin/next',
      args: 'start --port 3000',
      env: { NODE_ENV: 'production' },
      instances: 1,
      autorestart: true,
      max_memory_restart: '512M',
    },
    {
      name: 'brightx-admin',
      cwd: path.join(ROOT, 'apps/admin'),
      script: 'node_modules/next/dist/bin/next',
      args: 'start --port 3001',
      env: { NODE_ENV: 'production' },
      instances: 1,
      autorestart: true,
      max_memory_restart: '512M',
    },
  ],
};
```

> `next` is hoisted to the monorepo root `node_modules`, so if
> `apps/storefront/node_modules/next` does not exist, use
> `script: '../../node_modules/next/dist/bin/next'` (same for admin), or
> `script: 'npm', args: 'run start'` — each app's `start` script already pins the port.

Start **only the API** and check that it answers before building the frontends:

```bash
cd /var/www/brightxnew
pm2 start ecosystem.config.cjs --only brightx-api

curl -s http://127.0.0.1:4000/api/v1/health            # expect JSON with "database": "up"
curl -s http://127.0.0.1:4000/api/v1/catalog/brands | head -c 300   # expect a non-empty list
```

If the health check fails, run `pm2 logs brightx-api` — usually a `.env` value
(see Troubleshooting) — and fix it before continuing.

---

## 8. Build and start the storefront and admin

With the API running and the database seeded, build the two Next.js apps:

```bash
cd /var/www/brightxnew
npm run build:web
```

This produces the `.next/` builds with the `NEXT_PUBLIC_*` values from `.env` inlined; the
storefront reads its catalogue from `API_INTERNAL_URL` while it builds.

Start them, save the process list, and enable PM2 on boot:

```bash
pm2 start ecosystem.config.cjs --only brightx-storefront,brightx-admin
pm2 save
pm2 startup systemd      # then run the single command it prints (sudo ...)
```

> **Low-memory VPS:** if a build is killed (`Killed` / exit code 137), add swap
> (`sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`)
> and run the build again.

Useful PM2 commands:

```bash
pm2 status                       # list processes
pm2 logs                         # tail all logs
pm2 logs brightx-api             # one app
pm2 restart brightx-storefront   # restart one
pm2 restart all                  # restart everything
```

---

## 9. Configure Apache (reverse proxy)

Apache receives the public traffic on ports 80/443 and forwards it to the three Node apps
on `127.0.0.1`. Ubuntu's `apache2` package includes every module needed; turn them on:

```bash
sudo a2enmod proxy proxy_http headers rewrite ssl
sudo systemctl restart apache2
```

> **Hostinger VPS:** if this server also runs other Apache sites (or a panel such as
> CyberPanel/HestiaCP), keep their configs and only add the file below. Disable Apache's
> placeholder site (`000-default`) only if nothing else uses it.

### Option A — subdomains (recommended): one file for everything

The whole Apache setup is in the repo as
[`deploy/apache/procurewisepro.conf`](deploy/apache/procurewisepro.conf), **one file**
for every name:

| URL | Goes to |
| --- | --- |
| `https://procurewisepro.com` | storefront `127.0.0.1:3000` |
| `https://procurewisepro.com/api/v1/…` | API `127.0.0.1:4000` (path option) |
| `https://procurewisepro.com/admin` | redirect → `https://admin.procurewisepro.com` |
| `https://www.procurewisepro.com` | redirect → `https://procurewisepro.com` |
| `https://admin.procurewisepro.com` | admin `127.0.0.1:3001` |
| `https://api.procurewisepro.com` | API `127.0.0.1:4000` |
| `http://…` (any name) | redirect → `https://…` |

It uses one Let's Encrypt certificate for all four names at
`/etc/letsencrypt/live/procurewisepro.com/` (step 10).

**1. Back up and switch off the old site files.** If certbot already made a
`procurewisepro-le-ssl.conf` (or the site served a `DocumentRoot` such as
`/var/www/procurewisepro/public`), it must be disabled: two files claiming the same names
conflict, and the first one wins.

```bash
sudo cp -a /etc/apache2/sites-available /root/apache-sites-backup-$(date +%F)
ls /etc/apache2/sites-enabled/                 # see what is enabled now
sudo a2dissite procurewisepro-le-ssl.conf      # the old HTTPS file, if present
sudo a2dissite procurewisepro.conf             # the old HTTP file, if present
# A file NOT ending in .conf (e.g. procurewisepro.config) is never loaded; remove it:
sudo rm -f /etc/apache2/sites-available/procurewisepro.config
```

**2. Install the new file** (copy it from the repo — it is already on the server after
`git pull`):

```bash
sudo a2enmod proxy proxy_http headers rewrite ssl alias
sudo cp /var/www/brightxnew/deploy/apache/procurewisepro.conf /etc/apache2/sites-available/procurewisepro.conf
sudo a2ensite procurewisepro.conf
sudo apache2ctl configtest          # must print "Syntax OK"
sudo systemctl reload apache2
```

If `configtest` says `options-ssl-apache.conf` or a `.pem` file does not exist, do step 10
first, then run `configtest` and `reload` again.

**3. DNS.** Each name needs an **A record** pointing at this VPS's IP (Hostinger panel →
Domains → DNS): `@`, `www`, `admin`, `api`. Check with `dig +short admin.procurewisepro.com`.

### Option B — path-based (single domain)

If you only have one domain, serve the API under `/api` and the admin under `/admin`.
The more specific paths must come **before** `/`:

```apache
<VirtualHost *:80>
    ServerName procurewisepro.com
    ServerAlias www.procurewisepro.com

    ProxyPreserveHost On
    ProxyRequests     Off
    ProxyTimeout      60
    RequestHeader set X-Forwarded-Proto "expr=%{REQUEST_SCHEME}"
    LimitRequestBody 10485760

    # API: browser calls https://procurewisepro.com/api/v1/...
    ProxyPass        /api/ http://127.0.0.1:4000/api/
    ProxyPassReverse /api/ http://127.0.0.1:4000/api/

    # Admin under /admin. Keep the /admin prefix and NO trailing slash, so /admin itself
    # matches too. The admin app serves itself under /admin when NEXT_PUBLIC_ADMIN_URL ends in /admin.
    ProxyPass        /admin http://127.0.0.1:3001/admin
    ProxyPassReverse /admin http://127.0.0.1:3001/admin

    # Storefront at the root (keep last).
    ProxyPass        / http://127.0.0.1:3000/
    ProxyPassReverse / http://127.0.0.1:3000/
</VirtualHost>
```

With this layout set, in `.env` (then rebuild the frontend):

```dotenv
NEXT_PUBLIC_STOREFRONT_URL=https://procurewisepro.com
NEXT_PUBLIC_ADMIN_URL=https://procurewisepro.com/admin
NEXT_PUBLIC_API_URL=https://procurewisepro.com/api/v1
CORS_ORIGINS=https://procurewisepro.com
API_PUBLIC_URL=https://procurewisepro.com/api
```

> The admin reads its base path from `NEXT_PUBLIC_ADMIN_URL`: `https://procurewisepro.com/admin`
> makes it serve every page and asset under `/admin`. That value is baked in at build time, so
> after changing it run `npm run build:web` and `pm2 restart brightx-admin`.

---

## 10. Enable HTTPS (Let's Encrypt)

Install Certbot's Apache plugin and get **one certificate for all four names**. With
`certonly`, certbot only fetches the certificate: it does not edit the Apache files, so
`procurewisepro.conf` (step 9) stays as it is, and renewals keep working on their own.

```bash
sudo apt install -y certbot python3-certbot-apache

# Subdomain setup (DNS for all four names must already point at this server):
# certonly: get/expand the certificate without editing the Apache files.
sudo certbot certonly --apache --cert-name procurewisepro.com --expand \
     -d procurewisepro.com -d www.procurewisepro.com \
     -d admin.procurewisepro.com -d api.procurewisepro.com
sudo systemctl reload apache2

# Check: "Domains:" must list all four names.
sudo certbot certificates

# (Single-domain setup: just -d procurewisepro.com -d www.procurewisepro.com)
```

Then check that each name serves its own certificate
(an error such as `ERR_TLS_CERT_ALTNAME_INVALID` means a name is missing from the certificate
or its DNS points elsewhere):

```bash
curl -sI https://api.procurewisepro.com/api/v1/health | head -1    # expect HTTP/1.1 200
```

Certbot installs a renewal timer. Verify it:

```bash
sudo certbot renew --dry-run
```

---

## 11. Firewall

Allow SSH and web traffic only; PostgreSQL and the Node ports stay internal:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Apache Full'
sudo ufw enable
sudo ufw status
```

Ports **3000, 3001, 4000 and 5432 should NOT be open to the internet** — they are reached only
through Apache / localhost. (Hostinger also has a firewall in its VPS panel; if you use it,
allow 22, 80 and 443 there too.)

---

## 12. Verify the deployment

```bash
# Processes up?
pm2 status

# API reachable locally (expect a JSON response):
curl -i http://127.0.0.1:4000/api/v1/health

# Through Apache / public (subdomain setup):
curl -i https://api.procurewisepro.com/api/v1/health
```

Then open in a browser:

- Storefront → `https://procurewisepro.com`
- Admin → `https://admin.procurewisepro.com` (log in with `SEED_ADMIN_EMAIL` /
  `SEED_ADMIN_PASSWORD` if you ran the seed)

If the health check reports `"database": "down"`, re-check `DATABASE_URL` and that PostgreSQL
is running (`sudo systemctl status postgresql`).

---

## 13. Updating / redeploying

To ship new changes:

```bash
cd /var/www/brightxnew
git pull                      # or re-upload the archive

npm install                   # in case dependencies changed
npm run build:api             # rebuild packages + API
npm run db:migrate:deploy     # apply any new migrations
pm2 restart brightx-api       # new API must be up before the storefront builds

npm run build:web             # rebuild storefront + admin (reads the running API)
pm2 restart brightx-storefront brightx-admin
```

> Once everything is running, a plain `npm run build` also works, because the API is up.
> It fails only when the API is down, as on a first deploy.

> Because the frontend inlines `NEXT_PUBLIC_*` values, any change to those variables requires
> `npm run build:web` (with the API running) before restarting — a plain `pm2 restart` is not enough.

---

## 14. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Storefront build: `ApiError: We could not reach the store` / `Failed to collect page data for /brands/[slug]` | The API is not running (or `API_INTERNAL_URL` is wrong) during the build. Follow steps 6–8: `build:api` → migrate + seed → `pm2 start … --only brightx-api` → `build:web`. |
| Storefront build: `generateStaticParams functions must return at least one result` | The API is up but the database has no brands, categories or products. Run `npm run db:seed` (or add them in the admin), then `npm run build:web`. |
| API exits with `Invalid environment configuration` | A variable in `.env` is missing/malformed; the message names it. Compare with `.env.example`. |
| `The mock payment provider cannot be used in production` | With `NODE_ENV=production` you must set `PAYMENT_PROVIDER=razorpay` and real keys (or keep `NODE_ENV=development`). |
| Health shows `"database": "down"` | PostgreSQL is not running or `DATABASE_URL` is wrong. Check `sudo systemctl status postgresql` and the connection string. |
| `Cannot find module './generated/prisma/client.js'` | The Prisma client wasn't generated — run `npm run db:generate` (or a full `npm run build`). |
| Browser console shows **CORS** errors | Add the exact storefront/admin origin to `CORS_ORIGINS` (scheme + host, no trailing slash) and restart the API. |
| Frontend calls `localhost:4000` in production | `NEXT_PUBLIC_API_URL` was wrong at build time. Fix `.env`, then `npm run build` again. |
| `503 Service Unavailable` / `502 Proxy Error` from Apache | The Node app behind it isn't running or is on a different port. Check `pm2 status` / `pm2 logs`, and `/var/log/apache2/brightx-*-error.log`. |
| Apache: `Invalid command 'ProxyPass'` or `'RequestHeader'` | A module is off. Run `sudo a2enmod proxy proxy_http headers` and `sudo systemctl restart apache2`. |
| `ERR_TLS_CERT_ALTNAME_INVALID` in the browser or a build | The certificate does not cover that name, or its DNS points elsewhere. Check the A records, then re-run the `certbot certonly` command from step 10 (it lists every name). (The build itself should use `API_INTERNAL_URL`, not the public URL.) |
| Rate limiting / client IPs wrong behind Apache | Ensure `TRUST_PROXY=true` and that the VirtualHost has `RequestHeader set X-Forwarded-Proto` and the `headers` module is on (step 9). |
| Ports already in use | Change `API_PORT` in `.env` (and the API `ProxyPass` port in the Apache config), or the `--port` in each Next app's `start` script + PM2 args. |

---

## Appendix — systemd alternative (instead of PM2)

If you prefer systemd over PM2, create one unit per app. Example for the API:

```ini
# /etc/systemd/system/brightx-api.service
[Unit]
Description=BrightXstain API
After=network.target postgresql.service

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/brightxnew/apps/api
ExecStart=/usr/bin/node dist/main.js
Environment=NODE_ENV=production
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Duplicate for the storefront and admin, changing `WorkingDirectory` and using
`ExecStart=/usr/bin/node node_modules/next/dist/bin/next start --port 3000` (and `3001` for
admin). Then:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now brightx-api brightx-storefront brightx-admin
sudo systemctl status brightx-api
```

Make sure the `User=` can read the repo and the root `.env` (e.g. `chown -R www-data:www-data
/var/www/brightxnew`).
```
