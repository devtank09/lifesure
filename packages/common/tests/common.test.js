import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import pino from 'pino';
import { z } from 'zod';
import {
  BusinessRuleError,
  NotFoundError,
  correlationId,
  errorHandler,
  notFoundHandler,
  requireInternalKey,
  validate,
} from '../src/index.js';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(correlationId);
  app.post('/items', validate({ body: z.object({ name: z.string().min(2) }) }), (req, res) => res.json(req.body));
  app.get('/missing', () => {
    throw new NotFoundError('Item not found');
  });
  app.get('/rule', async () => {
    throw new BusinessRuleError('KYC_NOT_VERIFIED', 'KYC must be verified');
  });
  app.get('/boom', () => {
    throw new Error('secret internals');
  });
  app.get('/internal/x', requireInternalKey('the-key'), (_req, res) => res.json({ ok: true }));
  app.use(notFoundHandler);
  app.use(errorHandler(pino({ level: 'silent' })));
  return app;
}

describe('common middleware', () => {
  const app = buildApp();

  it('validates bodies and strips unknown fields', async () => {
    const good = await request(app).post('/items').send({ name: 'ok', extra: 1 });
    expect(good.body).toEqual({ name: 'ok' });

    const bad = await request(app).post('/items').send({ name: 'x' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(bad.body.error.details[0].path).toBe('body.name');
  });

  it('formats typed errors with a correlation id', async () => {
    const res = await request(app).get('/missing').set('x-correlation-id', 'abc');
    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: 'Item not found', correlationId: 'abc' });
  });

  it('exposes the business rule reason', async () => {
    const res = await request(app).get('/rule');
    expect(res.status).toBe(422);
    expect(res.body.error.details.reason).toBe('KYC_NOT_VERIFIED');
  });

  it('hides unexpected error details', async () => {
    const res = await request(app).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.message).not.toContain('secret');
  });

  it('protects internal routes with the internal key', async () => {
    expect((await request(app).get('/internal/x')).status).toBe(403);
    expect((await request(app).get('/internal/x').set('x-internal-key', 'wrong')).status).toBe(403);
    expect((await request(app).get('/internal/x').set('x-internal-key', 'the-key')).status).toBe(200);
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
