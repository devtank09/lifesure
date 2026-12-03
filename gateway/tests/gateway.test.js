import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import pino from 'pino';
import { createApp } from '../src/app.js';

const SECRET = 'test-secret-test-secret';
let upstream;
let app;

beforeAll(async () => {
  // A fake downstream service that echoes the headers it receives
  const fake = express();
  fake.get('/health', (_req, res) => res.json({ status: 'ok' }));
  fake.all('/{*path}', (req, res) => res.json({ path: req.path, headers: req.headers }));
  upstream = fake.listen(0);
  const url = `http://127.0.0.1:${upstream.address().port}`;

  const config = {
    JWT_ACCESS_SECRET: SECRET,
    AUTH_RATE_LIMIT_PER_MIN: 1000,
    USER_SERVICE_URL: url,
    PRODUCT_SERVICE_URL: url,
    POLICY_SERVICE_URL: url,
    PAYMENT_SERVICE_URL: url,
    CLAIMS_SERVICE_URL: url,
    NOTIFICATION_SERVICE_URL: url,
    ASSISTANT_SERVICE_URL: url,
  };
  app = createApp({ config, logger: pino({ level: 'silent' }) });
});

afterAll(() => upstream.close());

const token = (claims = {}, opts = {}) =>
  jwt.sign({ sub: 'user-1', email: 'a@b.com', name: 'Asha Rao', role: 'CUSTOMER', ...claims }, SECRET, {
    expiresIn: '5m',
    ...opts,
  });

describe('gateway', () => {
  it('lets public routes through without a token', async () => {
    const res = await request(app).post('/api/auth/login').send({});
    expect(res.status).toBe(200);
    expect(res.body.path).toBe('/api/auth/login');
  });

  it('rejects protected routes without a token', async () => {
    const res = await request(app).get('/api/users/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects expired tokens', async () => {
    const res = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token({}, { expiresIn: -10 })}`);
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/expired/);
  });

  it('forwards identity headers from a valid token and strips forged ones', async () => {
    const res = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token()}`)
      .set('x-user-role', 'ADMIN');
    expect(res.status).toBe(200);
    expect(res.body.headers['x-user-id']).toBe('user-1');
    expect(res.body.headers['x-user-role']).toBe('CUSTOMER');
    expect(decodeURIComponent(res.body.headers['x-user-name'])).toBe('Asha Rao');
    expect(res.body.headers.authorization).toBeUndefined();
    expect(res.body.headers['x-correlation-id']).toBeTruthy();
  });

  it('strips forged identity headers on public routes', async () => {
    const res = await request(app).get('/api/products').set('x-user-id', 'hacker').set('x-user-role', 'ADMIN');
    expect(res.body.headers['x-user-id']).toBeUndefined();
    expect(res.body.headers['x-user-role']).toBeUndefined();
  });

  it('does not expose internal endpoints', async () => {
    const res = await request(app).get('/internal/users/1');
    expect(res.status).toBe(404);
  });

  it('reports aggregated health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.services['user-service']).toBe('ok');
  });
});
