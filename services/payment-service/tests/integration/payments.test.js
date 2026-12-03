// HTTP tests against the real lifesure_payments database (infra must be running: npm run infra:up).
// Policy Service, RabbitMQ and Blob storage are replaced by fakes.
import { loadEnv } from '@lifesure/common';
import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../../src/app.js';
import { createPrisma } from '../../src/lib/prisma.js';

loadEnv('payment-service'); // root .env (ADR-023)

const config = {
  SERVICE_NAME: 'payment-service',
  POLICY_SERVICE_URL: 'http://unused',
  INTERNAL_API_KEY: 'test-key-123',
  MOCK_GATEWAY_DELAY_MS: 0,
};

let prisma;
let app;
let paymentService;
const published = [];
const blobs = new Map();
let payables = {}; // applicationId -> payable response

const fakeBroker = {
  publish: async (eventType, data, opts) => published.push({ eventType, data, ...opts }),
  check: () => {},
};
const fakeStorage = {
  upload: async ({ path, buffer }) => blobs.set(path, buffer),
  download: async (_c, path) => {
    const stream = new PassThrough();
    stream.end(blobs.get(path));
    return { stream, contentType: 'application/pdf', contentLength: blobs.get(path).length };
  },
  check: async () => {},
};
const fakePolicyApi = {
  get: async (_path, { query }) => payables[query.applicationId || query.policyId] ?? { payable: false, reason: 'Unknown' },
};

const customer = { id: randomUUID(), role: 'CUSTOMER', email: 'pay-test@example.com', name: 'Pay Test' };
const other = { id: randomUUID(), role: 'CUSTOMER', email: 'other@example.com', name: 'Other' };
const admin = { id: randomUUID(), role: 'ADMIN', email: 'admin@example.com', name: 'Admin' };
const as = (req, user) =>
  req
    .set('x-user-id', user.id)
    .set('x-user-role', user.role)
    .set('x-user-email', user.email)
    .set('x-user-name', encodeURIComponent(user.name));

const newApplication = (amount = 4734.75) => {
  const id = randomUUID();
  payables[id] = { payable: true, amount, description: 'Premium for test', userId: customer.id };
  return id;
};
const card = (number = '4242424242424242') => ({
  method: 'CARD',
  card: { number, expiry: '12/29', cvv: '123', name: 'Pay Test' },
});

describe.skipIf(!process.env.DATABASE_URL)('payments API (database)', () => {
  beforeAll(async () => {
    prisma = createPrisma();
    await prisma.$connect();
    ({ app, paymentService } = createApp({
      config,
      logger: pino({ level: 'silent' }),
      prisma,
      broker: fakeBroker,
      storage: fakeStorage,
      policyApi: fakePolicyApi,
      sleep: async () => {},
    }));
  });

  afterAll(async () => {
    await prisma.payment.deleteMany({ where: { userId: { in: [customer.id, other.id] } } });
    await prisma.$disconnect();
  });

  it('requires an Idempotency-Key and only lets customers pay', async () => {
    const applicationId = newApplication();
    const noKey = await as(request(app).post('/api/payments'), customer).send({ purpose: 'NEW_POLICY', applicationId });
    expect(noKey.status).toBe(400);
    const staff = await as(request(app).post('/api/payments'), admin)
      .set('Idempotency-Key', randomUUID())
      .send({ purpose: 'NEW_POLICY', applicationId });
    expect(staff.status).toBe(403);
  });

  it('takes the amount from the Policy Service and is idempotent per key', async () => {
    const applicationId = newApplication(1234.5);
    const key = randomUUID();
    const first = await as(request(app).post('/api/payments'), customer)
      .set('Idempotency-Key', key)
      .send({ purpose: 'NEW_POLICY', applicationId, amount: 1 });
    expect(first.status).toBe(201);
    expect(first.body.data.payment.amount).toBe(1234.5);
    expect(first.body.data.payment.paymentNumber).toMatch(/^PAY-\d{4}-\d{6}$/);
    expect(first.body.data.checkoutPath).toBe(`/app/checkout/${first.body.data.payment.id}`);

    const again = await as(request(app).post('/api/payments'), customer)
      .set('Idempotency-Key', key)
      .send({ purpose: 'NEW_POLICY', applicationId });
    expect(again.status).toBe(200);
    expect(again.body.data.payment.id).toBe(first.body.data.payment.id);
  });

  it('rejects items that are not payable', async () => {
    const res = await as(request(app).post('/api/payments'), customer)
      .set('Idempotency-Key', randomUUID())
      .send({ purpose: 'NEW_POLICY', applicationId: randomUUID() });
    expect(res.status).toBe(422);
    expect(res.body.error.details.reason).toBe('NOT_PAYABLE');
  });

  it('confirms once: success publishes payment.succeeded and stores a receipt', async () => {
    const applicationId = newApplication();
    const created = await as(request(app).post('/api/payments'), customer)
      .set('Idempotency-Key', randomUUID())
      .send({ purpose: 'NEW_POLICY', applicationId });
    const id = created.body.data.payment.id;

    const otherUser = await as(request(app).post(`/api/payments/${id}/confirm`), other).send(card());
    expect(otherUser.status).toBe(404);

    const res = await as(request(app).post(`/api/payments/${id}/confirm`), customer).send(card());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'SUCCEEDED', method: 'CARD', hasReceipt: true });
    expect(res.body.data.methodDetails.cardLast4).toBe('4242');

    const event = published.find((e) => e.eventType === 'payment.succeeded' && e.data.paymentId === id);
    expect(event.data).toMatchObject({ purpose: 'NEW_POLICY', applicationId, amount: 4734.75 });
    expect(event.recipient).toMatchObject({ userId: customer.id, email: customer.email });

    const twice = await as(request(app).post(`/api/payments/${id}/confirm`), customer).send(card());
    expect(twice.status).toBe(422);

    const receipt = await as(request(app).get(`/api/payments/${id}/receipt`), customer);
    expect(receipt.status).toBe(200);
    expect(receipt.headers['content-type']).toContain('application/pdf');
  });

  it('declined card -> FAILED + payment.failed', async () => {
    const applicationId = newApplication();
    const created = await as(request(app).post('/api/payments'), customer)
      .set('Idempotency-Key', randomUUID())
      .send({ purpose: 'NEW_POLICY', applicationId });
    const res = await as(request(app).post(`/api/payments/${created.body.data.payment.id}/confirm`), customer).send(
      card('4000000000000000'),
    );
    expect(res.body.data).toMatchObject({ status: 'FAILED', failureReason: 'Card declined', hasReceipt: false });
    expect(published.some((e) => e.eventType === 'payment.failed' && e.data.failureReason === 'Card declined')).toBe(true);
  });

  it('fails the payment if the item was paid elsewhere in the meantime', async () => {
    const applicationId = newApplication();
    const created = await as(request(app).post('/api/payments'), customer)
      .set('Idempotency-Key', randomUUID())
      .send({ purpose: 'NEW_POLICY', applicationId });
    payables[applicationId] = { payable: false, reason: 'Application is not awaiting payment' };
    const res = await as(request(app).post(`/api/payments/${created.body.data.payment.id}/confirm`), customer).send(card());
    expect(res.body.data.status).toBe('FAILED');
    expect(res.body.data.failureReason).toContain('No longer payable');
  });

  it('admin refunds are limited, and policy.cancelled refunds automatically (once)', async () => {
    const applicationId = newApplication(1000);
    const created = await as(request(app).post('/api/payments'), customer)
      .set('Idempotency-Key', randomUUID())
      .send({ purpose: 'NEW_POLICY', applicationId });
    const id = created.body.data.payment.id;
    await as(request(app).post(`/api/payments/${id}/confirm`), customer).send({ method: 'UPI', upiId: 'demo@okbank' });

    const tooMuch = await as(request(app).post(`/api/payments/${id}/refund`), admin).send({ amount: 1500, reason: 'test' });
    expect(tooMuch.status).toBe(422);
    const notAdmin = await as(request(app).post(`/api/payments/${id}/refund`), customer).send({ amount: 10, reason: 'test' });
    expect(notAdmin.status).toBe(403);

    const partial = await as(request(app).post(`/api/payments/${id}/refund`), admin).send({ amount: 400, reason: 'goodwill' });
    expect(partial.body.data).toMatchObject({ status: 'PARTIALLY_REFUNDED', refundedAmount: 400, refundableAmount: 600 });

    const event = { eventId: randomUUID(), eventType: 'policy.cancelled', data: { paymentId: id, refundAmount: 1000, policyNumber: 'LS-X' } };
    await paymentService.handlePolicyCancelled(event);
    await paymentService.handlePolicyCancelled(event); // duplicate delivery
    const after = await as(request(app).get(`/api/payments/${id}`), customer);
    expect(after.body.data).toMatchObject({ status: 'REFUNDED', refundedAmount: 1000, refundableAmount: 0 });
    expect(after.body.data.refunds).toHaveLength(2);
    expect(published.filter((e) => e.eventType === 'payment.refunded' && e.data.paymentId === id)).toHaveLength(2);
  });

  it('lists my payments; admin lists all', async () => {
    const mine = await as(request(app).get('/api/payments/me'), customer);
    expect(mine.body.meta.total).toBeGreaterThanOrEqual(5);
    expect(mine.body.data.every((p) => p.userId === customer.id)).toBe(true);
    const otherMine = await as(request(app).get('/api/payments/me'), other);
    expect(otherMine.body.meta.total).toBe(0);
    const all = await as(request(app).get(`/api/payments?userId=${customer.id}&status=SUCCEEDED`), admin);
    expect(all.status).toBe(200);
    expect(all.body.data.every((p) => p.status === 'SUCCEEDED')).toBe(true);
  });
});
