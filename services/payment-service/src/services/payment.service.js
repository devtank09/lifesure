import { BusinessRuleError, NotFoundError } from '@lifesure/common';
import { buildBlobPath } from '@lifesure/storage';
import {
  delay,
  processMockPayment,
  refundableAmount,
  refundedTotal,
  statusAfterRefund,
} from '../lib/mock-gateway.js';
import { buildReceiptPdf } from '../lib/receipt.js';

export const RECEIPTS_CONTAINER = 'receipts';

export function serializePayment(p) {
  return {
    id: p.id,
    paymentNumber: p.paymentNumber,
    userId: p.userId,
    purpose: p.purpose,
    applicationId: p.applicationId,
    policyId: p.policyId,
    description: p.description,
    amount: Number(p.amount),
    currency: p.currency,
    status: p.status,
    method: p.method,
    methodDetails: p.methodDetails,
    gatewayTxnId: p.gatewayTxnId,
    failureReason: p.failureReason,
    hasReceipt: Boolean(p.receiptBlobPath),
    refundedAmount: refundedTotal(p.refunds),
    refundableAmount: refundableAmount(p),
    refunds: (p.refunds || []).map((r) => ({
      id: r.id,
      amount: Number(r.amount),
      reason: r.reason,
      status: r.status,
      createdAt: r.createdAt,
    })),
    createdAt: p.createdAt,
    completedAt: p.completedAt,
  };
}

const recipientOf = (p) => ({ userId: p.userId, email: p.userEmail ?? undefined, name: p.userName ?? undefined });

export function createPaymentService({ prisma, policyApi, events, storage, config, logger, sleep = delay }) {
  async function nextPaymentNumber() {
    const year = new Date().getUTCFullYear();
    const c = await prisma.counter.upsert({
      where: { id: `PAY-${year}` },
      create: { id: `PAY-${year}`, seq: 1 },
      update: { seq: { increment: 1 } },
    });
    return `PAY-${year}-${String(c.seq).padStart(6, '0')}`;
  }

  /** Asks the Policy Service what (and whether) the user must pay. Never trust client amounts. */
  async function fetchPayable({ purpose, applicationId, policyId, userId }, correlationId) {
    const query = Object.fromEntries(
      Object.entries({ purpose, applicationId, policyId, userId }).filter(([, v]) => v !== null && v !== undefined),
    );
    return policyApi.get('/internal/payables', { query, correlationId });
  }

  async function findOwn(id, user) {
    const payment = await prisma.payment.findUnique({ where: { id }, include: { refunds: true } });
    if (!payment || (payment.userId !== user.id && user.role !== 'ADMIN')) throw new NotFoundError('Payment not found');
    return payment;
  }

  async function create(user, body, idempotencyKey, { correlationId } = {}) {
    // Same key from the same user -> same payment (safe retries / double clicks)
    const existing = await prisma.payment.findUnique({
      where: { userId_idempotencyKey: { userId: user.id, idempotencyKey } },
      include: { refunds: true },
    });
    if (existing) return { payment: serializePayment(existing), created: false };

    const payable = await fetchPayable({ ...body, userId: user.id }, correlationId);
    if (!payable?.payable) {
      throw new BusinessRuleError('NOT_PAYABLE', payable?.reason || 'Nothing to pay for this item');
    }

    const payment = await prisma.payment.create({
      data: {
        paymentNumber: await nextPaymentNumber(),
        userId: user.id,
        userEmail: user.email || payable.userEmail,
        userName: user.name || payable.userName,
        purpose: body.purpose,
        applicationId: body.applicationId,
        policyId: body.policyId,
        description: payable.description,
        amount: payable.amount,
        idempotencyKey,
      },
      include: { refunds: true },
    });
    return { payment: serializePayment(payment), created: true };
  }

  async function get(id, user) {
    return serializePayment(await findOwn(id, user));
  }

  /** Runs the mock gateway. Only CREATED payments can be confirmed (exactly once). */
  async function confirm(id, user, details, { correlationId } = {}) {
    const payment = await findOwn(id, user);
    if (payment.userId !== user.id) throw new NotFoundError('Payment not found');

    const claimed = await prisma.payment.updateMany({ where: { id, status: 'CREATED' }, data: { status: 'PROCESSING' } });
    if (claimed.count === 0) {
      throw new BusinessRuleError('INVALID_STATUS', `This payment is already ${payment.status.toLowerCase()}`);
    }

    // Re-check: something may have changed since the payment was created (e.g. already paid in another tab)
    let outcome;
    try {
      const payable = await fetchPayable({ ...payment, userId: payment.userId }, correlationId);
      if (!payable?.payable) {
        outcome = { success: false, failureReason: `No longer payable: ${payable?.reason || 'unknown'}`, methodDetails: null };
      } else if (Number(payable.amount) !== Number(payment.amount)) {
        outcome = { success: false, failureReason: 'The amount due has changed. Please start a new payment.', methodDetails: null };
      }
    } catch (err) {
      await prisma.payment.update({ where: { id }, data: { status: 'CREATED' } });
      throw err;
    }

    if (!outcome) {
      await sleep(config.MOCK_GATEWAY_DELAY_MS);
      outcome = processMockPayment(details.method, details);
    }

    let updated = await prisma.payment.update({
      where: { id },
      data: {
        status: outcome.success ? 'SUCCEEDED' : 'FAILED',
        method: details.method,
        methodDetails: outcome.methodDetails ?? undefined,
        gatewayTxnId: outcome.gatewayTxnId,
        failureReason: outcome.failureReason,
        completedAt: new Date(),
      },
      include: { refunds: true },
    });

    if (outcome.success) {
      updated = await storeReceipt(updated);
      await events.publish(
        'payment.succeeded',
        {
          paymentId: updated.id,
          paymentNumber: updated.paymentNumber,
          purpose: updated.purpose,
          applicationId: updated.applicationId,
          policyId: updated.policyId,
          amount: Number(updated.amount),
          method: updated.method,
          completedAt: updated.completedAt,
        },
        { recipient: recipientOf(updated), correlationId },
      );
    } else {
      await events.publish(
        'payment.failed',
        {
          paymentId: updated.id,
          paymentNumber: updated.paymentNumber,
          purpose: updated.purpose,
          applicationId: updated.applicationId,
          policyId: updated.policyId,
          amount: Number(updated.amount),
          failureReason: updated.failureReason,
        },
        { recipient: recipientOf(updated), correlationId },
      );
    }
    return serializePayment(updated);
  }

  /** The receipt is a nice-to-have: a storage failure is logged, the payment still succeeds. */
  async function storeReceipt(payment) {
    try {
      const pdf = await buildReceiptPdf(payment);
      const path = buildBlobPath(payment.userId, payment.id, `receipt-${payment.paymentNumber}.pdf`);
      await storage.upload({ container: RECEIPTS_CONTAINER, path, buffer: pdf, contentType: 'application/pdf' });
      return await prisma.payment.update({
        where: { id: payment.id },
        data: { receiptBlobPath: path },
        include: { refunds: true },
      });
    } catch (err) {
      logger.error({ err, paymentId: payment.id }, 'failed to store receipt');
      return payment;
    }
  }

  async function openReceipt(id, user) {
    const payment = await findOwn(id, user);
    if (!payment.receiptBlobPath) throw new NotFoundError('No receipt for this payment');
    const file = await storage.download(RECEIPTS_CONTAINER, payment.receiptBlobPath);
    return { fileName: `receipt-${payment.paymentNumber}.pdf`, ...file };
  }

  async function listMine(userId, { page, limit }) {
    const where = { userId };
    const [rows, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: { refunds: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.payment.count({ where }),
    ]);
    return { data: rows.map(serializePayment), meta: { page, limit, total } };
  }

  async function listAll({ status, purpose, userId, page, limit }) {
    const where = { ...(status && { status }), ...(purpose && { purpose }), ...(userId && { userId }) };
    const [rows, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: { refunds: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.payment.count({ where }),
    ]);
    return { data: rows.map(serializePayment), meta: { page, limit, total } };
  }

  /**
   * Refunds part or all of a successful payment (mock: always succeeds).
   * Used by admins and by the policy.cancelled consumer.
   */
  async function refund(paymentId, { amount, reason, initiatedBy, sourceEventId, correlationId }) {
    const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { refunds: true } });
    if (!payment) throw new NotFoundError('Payment not found');
    const refundable = refundableAmount(payment);
    if (refundable <= 0) throw new BusinessRuleError('NOT_REFUNDABLE', 'This payment cannot be refunded');
    if (amount > refundable) {
      throw new BusinessRuleError('REFUND_TOO_LARGE', `At most ₹${refundable} can be refunded`);
    }

    const [created, updated] = await prisma.$transaction(async (tx) => {
      const r = await tx.refund.create({
        data: { paymentId, amount, reason, initiatedBy, sourceEventId, status: 'SUCCEEDED' },
      });
      const p = await tx.payment.update({
        where: { id: paymentId },
        data: { status: statusAfterRefund(payment, amount) },
        include: { refunds: true },
      });
      return [r, p];
    });

    await events.publish(
      'payment.refunded',
      {
        paymentId,
        paymentNumber: updated.paymentNumber,
        refundId: created.id,
        refundAmount: Number(created.amount),
        reason,
      },
      { recipient: recipientOf(updated), correlationId },
    );
    return serializePayment(updated);
  }

  /** Consumer of policy.cancelled (docs/EVENTS.md §6). */
  async function handlePolicyCancelled(event) {
    const { paymentId, refundAmount, reason, policyNumber } = event.data || {};
    if (!paymentId || !(refundAmount > 0)) return;
    const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { refunds: true } });
    if (!payment) {
      logger.warn({ paymentId }, 'policy.cancelled refers to an unknown payment, skipping');
      return;
    }
    if (await prisma.refund.findUnique({ where: { sourceEventId: event.eventId } })) return;
    const amount = Math.min(refundAmount, refundableAmount(payment));
    if (amount <= 0) return;
    await refund(paymentId, {
      amount,
      reason: `Policy ${policyNumber ?? ''} cancelled${reason ? `: ${reason}` : ''}`.trim(),
      initiatedBy: 'SYSTEM',
      sourceEventId: event.eventId,
      correlationId: event.correlationId,
    });
  }

  return { create, get, confirm, openReceipt, listMine, listAll, refund, handlePolicyCancelled };
}
