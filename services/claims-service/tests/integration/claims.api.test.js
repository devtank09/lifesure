// HTTP flow against the real dev database (lifesure_claims), with fake policy/broker/storage.
// Skipped when no DATABASE_URL is configured (e.g. CI without Postgres).
import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { loadEnv, NotFoundError } from '@lifesure/common';

loadEnv('claims-service'); // root .env (ADR-023)
const hasDb = !!process.env.DATABASE_URL;

const customerId = randomUUID();
const otherId = randomUUID();
const officerId = randomUUID();
const policyId = randomUUID();

const policy = {
  id: policyId,
  policyNumber: 'LS-HLT-2026-999999',
  userId: customerId,
  userEmail: 'claimant@example.com',
  userName: 'Claim Ant',
  productCode: 'HEALTH_FAMILY_SHIELD',
  productName: 'Family Health Shield',
  insuranceType: 'HEALTH',
  status: 'ACTIVE',
  sumInsured: 500_000,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  riders: [],
  quoteInput: {},
  totalClaimedAmount: 0,
  remainingSumInsured: 500_000,
  claimTypes: ['HOSPITALIZATION', 'DAY_CARE'],
};

const published = [];
const blobs = new Map();
const fakes = {
  broker: { publish: async (type, data) => published.push({ type, data }), check: () => {} },
  storage: {
    upload: async ({ path, buffer }) => blobs.set(path, buffer),
    download: async (_c, path) => {
      const { Readable } = await import('node:stream');
      return { stream: Readable.from(blobs.get(path)), contentType: 'application/pdf', contentLength: blobs.get(path).length };
    },
    check: async () => {},
  },
  policyApi: {
    get: async (path) => {
      if (path === `/internal/policies/${policyId}`) return policy;
      throw new NotFoundError();
    },
  },
};

const as = (id, role) => ({ 'x-user-id': id, 'x-user-role': role, 'x-user-email': 'x@y.z', 'x-user-name': 'X' });
const CUSTOMER = as(customerId, 'CUSTOMER');
const OTHER = as(otherId, 'CUSTOMER');
const OFFICER = as(officerId, 'CLAIMS_OFFICER');
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

describe.skipIf(!hasDb)('claims API (integration)', () => {
  let app;
  let prisma;
  let claimId;

  beforeAll(async () => {
    const { createPrisma } = await import('../../src/lib/prisma.js');
    const { createApp } = await import('../../src/app.js');
    prisma = createPrisma();
    app = createApp({
      config: { SERVICE_NAME: 'claims-service' },
      logger: pino({ level: 'silent' }),
      prisma,
      ...fakes,
    });
  });

  afterAll(async () => {
    await prisma.claim.deleteMany({ where: { policyId } });
    await prisma.$disconnect();
  });

  const body = {
    policyId,
    claimType: 'DAY_CARE',
    incidentDate: '2026-11-25',
    description: 'Cataract surgery as a day-care procedure',
    claimedAmount: 40_000,
    payeeDetails: { name: 'Claim Ant', accountNumber: '123456789012', ifsc: 'hdfc0001234' },
  };

  it('lists claim types for the policy', async () => {
    const res = await request(app).get(`/api/claims/types?policyId=${policyId}`).set(CUSTOMER);
    expect(res.status).toBe(200);
    expect(res.body.data.map((t) => t.claimType)).toEqual(['HOSPITALIZATION', 'DAY_CARE']);
  });

  it('files a claim, masks the account and publishes claim.filed', async () => {
    const res = await request(app).post('/api/claims').set(CUSTOMER).send(body);
    expect(res.status).toBe(201);
    claimId = res.body.data.id;
    expect(res.body.data.claimNumber).toMatch(/^CLM-\d{4}-\d{6}$/);
    expect(res.body.data.status).toBe('SUBMITTED');
    expect(res.body.data.payeeDetails.accountNumber).toBe('XXXXXX9012');
    expect(res.body.data.payeeDetails.ifsc).toBe('HDFC0001234');
    expect(res.body.data.missingDocuments).toEqual(['HOSPITAL_BILL', 'PRESCRIPTION']);
    expect(published.at(-1).type).toBe('claim.filed');
  });

  it('hides claims and policies from other customers', async () => {
    expect((await request(app).get(`/api/claims/${claimId}`).set(OTHER)).status).toBe(404);
    expect((await request(app).post('/api/claims').set(OTHER).send(body)).status).toBe(404);
  });

  it('rejects ineligible claims with reasons', async () => {
    const res = await request(app).post('/api/claims').set(CUSTOMER).send({ ...body, claimedAmount: 900_000 });
    expect(res.status).toBe(422);
    expect(res.body.error.details.reason).toBe('CLAIM_NOT_ALLOWED');
  });

  it('officer self-assigns (SUBMITTED -> UNDER_REVIEW), cannot approve without documents', async () => {
    const assigned = await request(app).post(`/api/claims/${claimId}/assign`).set(OFFICER).send({ officerId });
    expect(assigned.body.data.status).toBe('UNDER_REVIEW');
    expect(assigned.body.data.assignedTo).toBe(officerId);
    const other = await request(app).post(`/api/claims/${claimId}/assign`).set(OFFICER).send({ officerId: otherId });
    expect(other.status).toBe(403);

    const approve = await request(app)
      .post(`/api/claims/${claimId}/status`)
      .set(OFFICER)
      .send({ toStatus: 'APPROVED', approvedAmount: 35_000 });
    expect(approve.status).toBe(422);
    expect(approve.body.error.details.reason).toBe('MISSING_DOCUMENTS');
  });

  it('info request -> customer uploads documents and responds', async () => {
    const info = await request(app)
      .post(`/api/claims/${claimId}/status`)
      .set(OFFICER)
      .send({ toStatus: 'INFO_REQUESTED', note: 'Please upload the hospital bill and prescription' });
    expect(info.body.data.status).toBe('INFO_REQUESTED');

    for (const docType of ['HOSPITAL_BILL', 'PRESCRIPTION']) {
      const up = await request(app)
        .post(`/api/claims/${claimId}/documents`)
        .set(CUSTOMER)
        .field('docType', docType)
        .attach('file', PDF, { filename: `${docType}.pdf`, contentType: 'application/pdf' });
      expect(up.status).toBe(201);
    }
    const responded = await request(app).post(`/api/claims/${claimId}/respond`).set(CUSTOMER).send({ note: 'Uploaded' });
    expect(responded.body.data.status).toBe('UNDER_REVIEW');
    expect(responded.body.data.missingDocuments).toEqual([]);

    const docId = responded.body.data.documents[0].id;
    const file = await request(app).get(`/api/claims/${claimId}/documents/${docId}/file`).set(CUSTOMER);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('application/pdf');
  });

  it('approve -> settle publishes claim.settled with history', async () => {
    const tooHigh = await request(app)
      .post(`/api/claims/${claimId}/status`)
      .set(OFFICER)
      .send({ toStatus: 'APPROVED', approvedAmount: 50_000 });
    expect(tooHigh.status).toBe(422);

    const approved = await request(app)
      .post(`/api/claims/${claimId}/status`)
      .set(OFFICER)
      .send({ toStatus: 'APPROVED', approvedAmount: 35_000, note: 'Within limits' });
    expect(approved.body.data.status).toBe('APPROVED');

    const settled = await request(app).post(`/api/claims/${claimId}/status`).set(OFFICER).send({ toStatus: 'SETTLED' });
    expect(settled.body.data.status).toBe('SETTLED');
    expect(settled.body.data.settlementReference).toMatch(/^SETTLE-/);
    expect(settled.body.data.history.map((h) => h.toStatus)).toEqual([
      'SUBMITTED',
      'UNDER_REVIEW',
      'INFO_REQUESTED',
      'UNDER_REVIEW',
      'APPROVED',
      'SETTLED',
    ]);
    const event = published.at(-1);
    expect(event.type).toBe('claim.settled');
    expect(event.data).toMatchObject({ approvedAmount: 35_000, terminatesPolicy: false, policyId });

    const upload = await request(app)
      .post(`/api/claims/${claimId}/documents`)
      .set(CUSTOMER)
      .field('docType', 'OTHER')
      .attach('file', PDF, { filename: 'late.pdf', contentType: 'application/pdf' });
    expect(upload.status).toBe(422);
  });

  it('lists claims for the customer and the staff queue', async () => {
    const mine = await request(app).get('/api/claims/me').set(CUSTOMER);
    expect(mine.body.meta.total).toBeGreaterThanOrEqual(1);
    const queue = await request(app).get('/api/claims?assignedTo=me&status=SETTLED').set(OFFICER);
    expect(queue.body.data.some((c) => c.id === claimId)).toBe(true);
    expect((await request(app).get('/api/claims').set(CUSTOMER)).status).toBe(403);
  });

  it('customers can withdraw a submitted claim', async () => {
    const res = await request(app).post('/api/claims').set(CUSTOMER).send({ ...body, claimedAmount: 1000 });
    const withdrawn = await request(app).post(`/api/claims/${res.body.data.id}/withdraw`).set(CUSTOMER);
    expect(withdrawn.body.data.status).toBe('WITHDRAWN');
  });
});
