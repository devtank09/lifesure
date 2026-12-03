// Uses a throw-away MongoDB database (infra must be running: npm run infra:up). The mailer is faked.
import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../../src/app.js';

const MONGO_URL = process.env.TEST_MONGO_URL || 'mongodb://localhost:27017/lifesure_notifications_test';
const config = { SERVICE_NAME: 'notification-service', FRONTEND_URL: 'http://localhost:5173' };
const sent = [];
let failNextEmail = false;
const fakeMailer = {
  send: async (mail) => {
    if (failNextEmail) {
      failNextEmail = false;
      throw new Error('SMTP down');
    }
    sent.push(mail);
  },
};

let app;
let service;
let mongoUp = true;
const userId = randomUUID();
const as = (req, id = userId, role = 'CUSTOMER') => req.set('x-user-id', id).set('x-user-role', role);
const event = (eventType, data, recipient = { userId, email: 'asha@example.com', name: 'Asha Rao', phone: '9876543210' }) => ({
  eventId: randomUUID(),
  eventType,
  data,
  recipient,
});

beforeAll(async () => {
  try {
    await mongoose.connect(MONGO_URL, { serverSelectionTimeoutMS: 2000 });
    await mongoose.connection.dropDatabase();
    await mongoose.syncIndexes();
  } catch {
    mongoUp = false;
    return;
  }
  ({ app, notificationService: service } = createApp({
    config,
    logger: pino({ level: 'silent' }),
    broker: { check: () => {} },
    mailer: fakeMailer,
  }));
});

afterAll(async () => {
  if (mongoUp) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('notification handling (database)', () => {
  it('creates in-app + email (+ mock SMS for selected events)', async ({ skip }) => {
    if (!mongoUp) skip();
    const e = event('policy.issued', { policyId: 'pol1', policyNumber: 'LS-HLT-2026-000001', startDate: '2026-12-01', endDate: '2027-11-30' });
    const records = await service.handleEvent(e);
    expect(records.map((r) => `${r.channel}:${r.status}`).sort()).toEqual(['EMAIL:SENT', 'IN_APP:SENT', 'SMS:SENT']);
    const mail = sent.at(-1);
    expect(mail.subject).toBe('Your policy LS-HLT-2026-000001 is issued');
    expect(mail.to).toContain('asha@example.com');
    expect(mail.text).toContain('http://localhost:5173/app/policies/pol1');
  });

  it('is idempotent per event and channel', async ({ skip }) => {
    if (!mongoUp) skip();
    const e = event('claim.filed', { claimId: 'c1', claimNumber: 'CLM-1', policyNumber: 'LS-1', claimedAmount: 100 });
    await service.handleEvent(e);
    const before = sent.length;
    const second = await service.handleEvent(e);
    expect(second.filter((r) => r.channel === 'IN_APP')).toHaveLength(0);
    expect(second).toHaveLength(0);
    expect(sent.length).toBe(before); // no second email
    expect(await mongoose.model('Notification').countDocuments({ eventId: e.eventId })).toBe(2);
  });

  it('records email failures without losing the in-app notification', async ({ skip }) => {
    if (!mongoUp) skip();
    failNextEmail = true;
    const records = await service.handleEvent(event('payment.failed', { paymentId: 'p', paymentNumber: 'PAY-1', amount: 10, failureReason: 'Card declined', applicationId: 'a' }));
    expect(records.find((r) => r.channel === 'EMAIL').status).toBe('FAILED');
    expect(records.find((r) => r.channel === 'IN_APP').status).toBe('SENT');
  });

  it('skips email without an address and SMS without a phone; ignores unknown events', async ({ skip }) => {
    if (!mongoUp) skip();
    const records = await service.handleEvent(
      event('claim.settled', { claimId: 'c', claimNumber: 'CLM-2', approvedAmount: 5, settlementReference: 'S' }, { userId }),
    );
    expect(records.map((r) => `${r.channel}:${r.status}`).sort()).toEqual(['IN_APP:SENT', 'SMS:SKIPPED']);
    expect(await service.handleEvent(event('unknown.event', {}))).toEqual([]);
  });

  it('API: my notifications, unread count, mark read, read all, admin log', async ({ skip }) => {
    if (!mongoUp) skip();
    const list = await as(request(app).get('/api/notifications/me'));
    expect(list.status).toBe(200);
    expect(list.body.data.every((n) => n.channel === 'IN_APP' && n.userId === userId)).toBe(true);
    const total = list.body.meta.total;
    expect(total).toBeGreaterThanOrEqual(4);

    expect((await as(request(app).get('/api/notifications/me/unread-count'))).body.data.count).toBe(total);

    const id = list.body.data[0].id;
    const other = await as(request(app).patch(`/api/notifications/${id}/read`), randomUUID());
    expect(other.status).toBe(404);
    const read = await as(request(app).patch(`/api/notifications/${id}/read`));
    expect(read.body.data.read).toBe(true);
    expect((await as(request(app).get('/api/notifications/me?unread=true'))).body.meta.total).toBe(total - 1);

    await as(request(app).patch('/api/notifications/me/read-all'));
    expect((await as(request(app).get('/api/notifications/me/unread-count'))).body.data.count).toBe(0);

    expect((await as(request(app).get('/api/notifications'))).status).toBe(403);
    const log = await as(request(app).get('/api/notifications?channel=EMAIL&status=FAILED'), randomUUID(), 'ADMIN');
    expect(log.status).toBe(200);
    expect(log.body.data).toHaveLength(1);
    expect(log.body.data[0].error).toBe('SMTP down');
  });
});
