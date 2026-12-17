import { type INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { API_VERSION, APP_NAME, parseList } from '@brightxstain/shared';
import type { Env } from './config/env.validation.js';

/**
 * Global HTTP configuration. Shared by main.ts and the e2e tests so both run
 * the app exactly the same way.
 */
export function setupApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const express = app as NestExpressApplication;

  if (config.get('TRUST_PROXY', { infer: true })) express.set('trust proxy', 1);
  express.disable('x-powered-by');
  // Swagger UI needs inline scripts/styles; the API itself serves only JSON.
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }));

  app.setGlobalPrefix(config.get('API_PREFIX', { infer: true }));
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: API_VERSION });
  app.enableCors({
    origin: parseList(config.get('CORS_ORIGINS', { infer: true })),
    credentials: true,
    exposedHeaders: ['x-request-id', 'x-cart-token'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.enableShutdownHooks();
}

const TAGS: [string, string][] = [
  ['Authentication', 'Sign-in, tokens and sessions for customers and staff.'],
  ['Users', 'Staff accounts.'],
  ['Roles', 'Role-based permissions for staff.'],
  ['Customers', 'Customer profiles (admin) and the signed-in customer profile.'],
  ['Addresses', "The signed-in customer's address book."],
  ['Catalog (public)', 'Storefront browsing: products, categories, brands, facets.'],
  ['Products', 'Product management, including variants and images.'],
  ['Categories', 'Category tree.'],
  ['Brands', 'Brands.'],
  ['Attributes', 'Product attributes and their allowed values.'],
  ['Pricing', 'Bulk price changes, sale schedules and price history.'],
  ['GST', 'GST slabs and tax calculation.'],
  ['Inventory', 'Stock levels, adjustments, transfers and the movement ledger.'],
  ['Warehouses', 'Fulfilment locations.'],
  ['Cart', 'Shopping cart for guests (X-Cart-Token header) and customers.'],
  ['Wishlist', "The signed-in customer's wishlist."],
  ['Coupons', 'Coupon codes and automatic promotions.'],
  ['Checkout', 'Quotes and order placement.'],
  ['Orders', 'Order management and customer order history.'],
  ['Payments', 'Payment intents, capture, webhooks.'],
  ['Shipments', 'Carriers, shipments and tracking.'],
  ['Returns', 'Return requests and their processing.'],
  ['Refunds', 'Refunds against payments.'],
  ['Loyalty', 'Points, tiers, earning rules and rewards.'],
  ['Reviews', 'Product reviews and moderation.'],
  ['Notifications', 'Message templates, delivery log and the staff inbox.'],
  ['CMS', 'Pages and content blocks.'],
  ['SEO', 'Meta tags, redirects, sitemap.'],
  ['Configuration', 'Store settings.'],
  ['Reports', 'Dashboard KPIs, sales, GST and inventory reports.'],
  ['Audit logs', 'Who changed what, and when.'],
  ['Health', 'Liveness and database status.'],
];

/** Mounts Swagger UI at /<prefix>/docs and the raw spec at /<prefix>/docs-json. */
export function setupSwagger(app: INestApplication): string {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const path = `${config.get('API_PREFIX', { infer: true })}/docs`;

  const builder = new DocumentBuilder()
    .setTitle(`${APP_NAME} API`)
    .setDescription(
      [
        `REST API for the ${APP_NAME} storefront and admin dashboard.`,
        '',
        '**Conventions**',
        '- Money is an integer number of **paise** (₹1,299.00 = `129900`). Rates are **basis points** (18% = `1800`).',
        '- Lists accept `page`, `pageSize` (max 100), `sort` (`-createdAt,name`) and `q`, and return `{ data, meta }`.',
        '- Errors share one shape: `{ statusCode, error, message, path, timestamp, requestId }`.',
        '- Authenticate with `Authorization: Bearer <accessToken>` from `/auth/login` or `/auth/staff/login`.',
        '- Guest carts use the `X-Cart-Token` header returned by the cart endpoints.',
        '- `POST /checkout/orders` accepts an `Idempotency-Key` header; retries return the same order.',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addBearerAuth();
  for (const [name, description] of TAGS) builder.addTag(name, description);

  const document = SwaggerModule.createDocument(app, builder.build());
  SwaggerModule.setup(path, app, document, {
    jsonDocumentUrl: `${path}-json`,
    swaggerOptions: { persistAuthorization: true, tagsSorter: 'alpha', docExpansion: 'none' },
  });

  return path;
}
