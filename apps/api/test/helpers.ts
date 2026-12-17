import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

export const API = '/api/v1';

export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: ['error', 'warn'] });
  setupApp(app);
  await app.init();
  return { app: app as INestApplication<App>, prisma: app.get(PrismaService) };
}

export function client(app: INestApplication<App>) {
  const server = app.getHttpServer();
  return {
    get: (url: string, token?: string) => withAuth(request(server).get(API + url), token),
    post: (url: string, body: unknown, token?: string) => withAuth(request(server).post(API + url), token).send(body as object),
    patch: (url: string, body: unknown, token?: string) => withAuth(request(server).patch(API + url), token).send(body as object),
    put: (url: string, body: unknown, token?: string) => withAuth(request(server).put(API + url), token).send(body as object),
    delete: (url: string, token?: string) => withAuth(request(server).delete(API + url), token),
    raw: request(server),
  };
}

function withAuth<T extends request.Test>(req: T, token?: string): T {
  return token ? (req.set('Authorization', `Bearer ${token}`)) : req;
}

export const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export async function registerCustomer(api: ReturnType<typeof client>) {
  const email = `${unique('shopper')}@example.com`;
  const res = await api.post('/auth/register', { name: 'Test Shopper', email, password: 'Shopper@12345', phone: '9876543210' }).expect(201);
  const token = res.body.accessToken as string;
  const address = await api
    .post('/me/addresses', { name: 'Test Shopper', phone: '9876543210', line1: '12 Marine Drive', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' }, token)
    .expect(201);
  return { email, token, addressId: address.body.id as string, customerId: res.body.user.customerId as string };
}

export async function staffToken(api: ReturnType<typeof client>) {
  const res = await api
    .post('/auth/staff/login', {
      email: process.env['SEED_ADMIN_EMAIL'] ?? 'admin@brightxstain.local',
      password: process.env['SEED_ADMIN_PASSWORD'] ?? 'Admin@12345',
    })
    .expect(200);
  return res.body.accessToken as string;
}
