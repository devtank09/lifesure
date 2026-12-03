// End-to-end through the HTTP routes and the payment consumer, against the real Postgres
// (DATABASE_URL from .env). Other services, the broker and blob storage are faked.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { loadEnv } from '@lifesure/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '../../src/generated/prisma/index.js';
import { createApp } from '../../src/app.js';
import { createHandler } from '../../src/events/consumers.js';

loadEnv('policy-service'); // root .env (ADR-023)
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('policy flow (integration)', () => {
  const prisma = new PrismaClient();
  const published = [];
  const userId = randomUUID();
  const quoteId = randomUUID().replaceAll('-', '').slice(0, 24);
  const uploads = new Map();
  let app;
  let handler;
  let kycStatus = 'VERIFIED';

  const quote = {
    id: quoteId,
    userId,
    isValid: true,
    status: 'ACTIVE',
    quoteNumber: 'Q-2026-999999',
    productCode: 'PA_SAFE_GUARD',
    productName: 'SafeGuard Personal Accident',
    productVersion: 1,
    type: 'PERSONAL_ACCIDENT',
    input: { age: 30, occupationClass: 2, annualIncome: 600000, sumInsured: 2500000 },
    selectedRiders: ['HOSPITAL_CASH'],
    paymentFrequency: 'ANNUAL',
    sumInsured: 2500000,
    policyTermYears: 1,
    premium: { instalmentAmount: 4071, riders: [{ code: 'HOSPITAL_CASH', name: 'Hospital cash', premium: 1200 }], details: {} },
    validUntil: new Date(Date.now() + 20 * 86400000).toISOString(),
  };
  const clients = {
    product: {
      get: async () => quote,
      post: async () => ({ sumInsured: 2500000, premium: { instalmentAmount: 4100, breakdown: [], riders: [] } }),
    },
    user: {
      get: async () => ({ id: userId, name: 'Test User', email: 't@x.com', phone: '9876543210', kycStatus, profile: {} }),
    },
  };
  const headers = { 'x-user-id': userId, 'x-user-role': 'CUSTOMER', 'x-user-email': 't@x.com', 'x-user-name': 'Test%20User' };
  const admin = { 'x-user-id': randomUUID(), 'x-user-role': 'ADMIN' };

  beforeAll(() => {
    const built = createApp({
      config: { SERVICE_NAME: 'policy-test', INTERNAL_API_KEY: 'k'.repeat(10), FREE_LOOK_DAYS: 15, ALLOW_JOB_TRIGGER: true, PRODUCT_SERVICE_URL: 'http://127.0.0.1:9' },
      logger: pino({ level: 'silent' }),
      prisma,
      broker: { publish: async (type, data) => published.push({ type, data }), check: () => {} },
      storage: {
        upload: async ({ path, buffer }) => uploads.set(path, buffer),
        download: async (_c, path) => {
          const { Readable } = await import('node:stream');
          return { stream: Readable.from(uploads.get(path)), contentType: 'application/pdf' };
        },
        check: async () => {},
      },
      clients,
    });
    app = built.app;
    handler = createHandler({ policyService: built.policyService });
  });
  afterAll(() => prisma.$disconnect());

  let appId;
  let policyId;

  it('creates a draft from the quote, prefilled and premium locked', async () => {
    const res = await request(app).post('/api/applications').set(headers).send({ quoteId });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'DRAFT', finalPremium: 4071, insuranceType: 'PERSONAL_ACCIDENT' });
    expect(res.body.data.applicationNumber).toMatch(/^APP-\d{4}-\d{6}$/);
    appId = res.body.data.id;
    expect((await request(app).post('/api/applications').set(headers).send({ quoteId })).status).toBe(409);
  });

  it('rejects submit while incomplete / KYC not verified', async () => {
    kycStatus = 'NOT_STARTED';
    const res = await request(app).post(`/api/applications/${appId}/submit`).set(headers);
    expect(res.status).toBe(422);
    expect(res.body.error.details.reason).toBe('KYC_NOT_VERIFIED');
    kycStatus = 'VERIFIED';
  });

  it('fills the application and submits: high SI is not needed, so auto-approved', async () => {
    const dob = `${new Date().getUTCFullYear() - 30}-01-15`;
    const patch = await request(app)
      .patch(`/api/applications/${appId}`)
      .set(headers)
      .send({
        proposerDetails: { fullName: 'Test User', dateOfBirth: dob, gender: 'MALE', email: 't@x.com', phone: '9876543210', addressLine1: '1 Road', city: 'Pune', state: 'MH', pincode: '411001' },
        insuredDetails: { fullName: 'Test User', dateOfBirth: dob, gender: 'MALE' },
        nominees: [{ fullName: 'Nominee One', relationship: 'SPOUSE', dateOfBirth: '1990-01-01', sharePercent: 100 }],
        declarations: {},
      });
    expect(patch.status).toBe(200);
    const res = await request(app).post(`/api/applications/${appId}/submit`).set(headers);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'PAYMENT_PENDING', underwritingDecision: 'AUTO_APPROVED' });
    expect(published.map((e) => e.type)).toEqual(['application.submitted', 'application.approved']);
  });

  it('payables returns the locked amount to the owner only', async () => {
    const key = { 'x-internal-key': 'k'.repeat(10) };
    const ok = await request(app).get(`/internal/payables?purpose=NEW_POLICY&applicationId=${appId}&userId=${userId}`).set(key);
    expect(ok.body.data).toMatchObject({ payable: true, amount: 4071, userEmail: 't@x.com' });
    const other = await request(app).get(`/internal/payables?purpose=NEW_POLICY&applicationId=${appId}&userId=${randomUUID()}`).set(key);
    expect(other.body.data.payable).toBe(false);
    expect((await request(app).get('/internal/payables?purpose=NEW_POLICY')).status).toBe(403);
  });

  it('payment.succeeded issues the policy with PDF, idempotently', async () => {
    const event = {
      eventId: randomUUID(),
      eventType: 'payment.succeeded',
      data: { paymentId: randomUUID(), purpose: 'NEW_POLICY', applicationId: appId, amount: 4071, completedAt: new Date().toISOString() },
    };
    await handler(event);
    await handler(event); // duplicate delivery: no second policy
    const mine = await request(app).get('/api/policies/me').set(headers);
    expect(mine.body.data).toHaveLength(1);
    const p = mine.body.data[0];
    policyId = p.id;
    expect(p).toMatchObject({ status: 'ACTIVE', premiumAmount: 4071, sumInsured: 2500000, hasDocument: true, remainingSumInsured: 2500000 });
    expect(p.policyNumber).toMatch(/^LS-PAC-\d{4}-\d{6}$/);
    expect(published.map((e) => e.type)).toContain('policy.issued');

    const app2 = await request(app).get(`/api/applications/${appId}`).set(headers);
    expect(app2.body.data.status).toBe('COMPLETED');

    const pdf = await request(app).get(`/api/policies/${policyId}/document`).set(headers);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
  });

  it('other customers cannot see the policy', async () => {
    const res = await request(app).get(`/api/policies/${policyId}`).set({ ...headers, 'x-user-id': randomUUID() });
    expect(res.status).toBe(404);
  });

  it('claim.settled updates the claimed total', async () => {
    await handler({ eventId: randomUUID(), eventType: 'claim.settled', data: { policyId, claimId: randomUUID(), approvedAmount: 50000, terminatesPolicy: false } });
    const res = await request(app).get(`/api/policies/${policyId}`).set(headers);
    expect(res.body.data).toMatchObject({ totalClaimedAmount: 50000, remainingSumInsured: 2450000 });
    expect(res.body.data.history.map((h) => h.eventType)).toEqual(['ISSUED', 'CLAIM_SETTLED']);
  });

  it('cancellation after a settled claim refunds nothing', async () => {
    const res = await request(app).post(`/api/policies/${policyId}/cancel`).set(headers).send({ reason: 'No longer needed' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('CANCELLED');
    const ev = published.find((e) => e.type === 'policy.cancelled');
    expect(ev.data).toMatchObject({ refundAmount: 0, withinFreeLook: true });
  });

  it('a converted quote cannot be applied for again', async () => {
    const created = await request(app).post('/api/applications').set(headers).send({ quoteId });
    expect(created.status).toBe(409);
  });

  it('jobs can be triggered internally', async () => {
    const res = await request(app).post('/internal/jobs/expire-applications/run').set({ 'x-internal-key': 'k'.repeat(10) });
    expect(res.status).toBe(200);
    expect(res.body.data.job).toBe('expire-applications');
  });

  it('admin list requires ADMIN', async () => {
    expect((await request(app).get('/api/applications').set(headers)).status).toBe(403);
    expect((await request(app).get('/api/applications?status=UNDER_REVIEW').set(admin)).status).toBe(200);
  });
});
