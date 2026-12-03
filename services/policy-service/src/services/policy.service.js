import { BusinessRuleError, NotFoundError } from '@lifesure/common';
import { isStaff } from '@lifesure/auth';
import { buildBlobPath } from '@lifesure/storage';
import { nextNumber } from '../lib/prisma.js';
import { recipientOf } from '../lib/events.js';
import { renderPolicyPdf } from '../lib/pdf.js';
import { serializePolicy } from '../lib/serializers.js';
import { addYears, endDateFor, iso, nextDueAfter, toDateOnly } from '../rules/dates.js';
import { nomineeProblems } from '../rules/underwriting.js';
import {
  TYPE_CODE,
  applicationPayable,
  computeRefund,
  premiumPayable,
  renewalInput,
  renewalWindow,
} from '../rules/policy-rules.js';

export const POLICY_CONTAINER = 'policy-documents';
const DETAIL = { nominees: { orderBy: { createdAt: 'asc' } }, events: { orderBy: { createdAt: 'asc' } } };
const asDate = (s) => new Date(`${s}T00:00:00Z`);

export function createPolicyService({ prisma, events, clients, storage, config, logger }) {
  async function load(id, include = DETAIL) {
    const p = await prisma.policy.findUnique({ where: { id }, include });
    if (!p) throw new NotFoundError('Policy not found');
    return p;
  }

  async function loadFor(id, user) {
    const p = await load(id);
    if (p.userId !== user.id && !isStaff(user)) throw new NotFoundError('Policy not found');
    return p;
  }

  const withRenewal = (p) => serializePolicy(p, { renewal: renewalWindow(p) });

  // ------------------------------------------------------------------ issuing (payment.succeeded NEW_POLICY)
  async function issueFromPayment(data, { correlationId } = {}) {
    const app = await prisma.policyApplication.findUnique({ where: { id: data.applicationId }, include: { nominees: true, policy: true } });
    if (!app) throw new NotFoundError(`Application ${data.applicationId} not found`);
    if (app.policy) return app.policy; // already issued (idempotent)
    if (app.status !== 'PAYMENT_PENDING') {
      logger.warn({ applicationId: app.id, status: app.status }, 'payment for an application that is not payable');
    }

    let claimTypes = [];
    try {
      const res = await fetch(new URL(`/api/products/${app.productCode}`, config.PRODUCT_SERVICE_URL), {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) claimTypes = (await res.json()).data.claimTypes || [];
    } catch (err) {
      logger.warn({ err: err.message }, 'could not load product claim types');
    }

    const start = toDateOnly(data.completedAt || new Date());
    const end = endDateFor(start, app.policyTermYears);
    const snapshot = app.quoteSnapshot;
    const policyNumber = await nextNumber(prisma, `LS-${TYPE_CODE[app.insuranceType]}`, start);

    const policy = await prisma.$transaction(async (tx) => {
      const p = await tx.policy.create({
        data: {
          policyNumber,
          applicationId: app.id,
          userId: app.userId,
          userEmail: app.userEmail,
          userName: app.userName,
          productCode: app.productCode,
          productName: app.productName,
          insuranceType: app.insuranceType,
          sumInsured: app.sumInsured,
          premiumAmount: app.finalPremium,
          paymentFrequency: app.paymentFrequency,
          startDate: start,
          endDate: end,
          nextDueDate: app.insuranceType === 'TERM_LIFE' ? nextDueAfter(start, app.paymentFrequency, end) : null,
          coverageDetails: { insured: app.insuredDetails, quoteDetails: snapshot.premium?.details || {} },
          riders: snapshot.premium?.riders || [],
          quoteInput: snapshot.input,
          claimTypes,
          currentPeriodPaymentId: data.paymentId,
        },
      });
      await tx.nominee.updateMany({ where: { applicationId: app.id }, data: { policyId: p.id } });
      await tx.policyApplication.update({ where: { id: app.id }, data: { status: 'COMPLETED' } });
      await tx.policyEvent.create({
        data: { policyId: p.id, eventType: 'ISSUED', details: { paymentId: data.paymentId, amount: data.amount } },
      });
      return p;
    });

    // PDF outside the transaction: a failure does not undo the policy
    try {
      const full = await load(policy.id, { nominees: true });
      const pdf = await renderPolicyPdf(full, app);
      const path = buildBlobPath(policy.userId, policy.id, `policy-${policyNumber}.pdf`);
      await storage.upload({ container: POLICY_CONTAINER, path, buffer: pdf, contentType: 'application/pdf' });
      await prisma.policy.update({ where: { id: policy.id }, data: { documentBlobPath: path } });
    } catch (err) {
      logger.error({ err, policyId: policy.id }, 'failed to generate policy PDF');
    }

    await events.publish(
      'policy.issued',
      {
        policyId: policy.id,
        policyNumber,
        applicationId: app.id,
        insuranceType: app.insuranceType,
        productCode: app.productCode,
        startDate: iso(start),
        endDate: iso(end),
        sumInsured: Number(app.sumInsured),
        premiumAmount: Number(app.finalPremium),
        paymentFrequency: app.paymentFrequency,
      },
      { recipient: recipientOf(app), correlationId },
    );
    return policy;
  }

  // ------------------------------------------------------------------ renewal & instalments
  async function priceRenewal(policy, { correlationId } = {}) {
    const window = renewalWindow(policy);
    if (!window.eligible) return window;
    const input = renewalInput(policy.insuranceType, policy.quoteInput, { hadSettledClaim: Number(policy.totalClaimedAmount) > 0 });
    const riders = (policy.riders || []).map((r) => r.code);
    const body = { productCode: policy.productCode, input, riders, paymentFrequency: policy.paymentFrequency };
    let result;
    let droppedRiders = [];
    try {
      result = await clients.product.post('/internal/premium/calculate', body, { correlationId });
    } catch (err) {
      if (err.status !== 422 || !riders.length) return { eligible: false, reason: err.message };
      // A rider may no longer be allowed (e.g. zero depreciation after 5 years): renew without riders
      droppedRiders = riders;
      result = await clients.product.post('/internal/premium/calculate', { ...body, riders: [] }, { correlationId });
    }
    return {
      eligible: true,
      amount: result.premium.instalmentAmount,
      breakdown: result.premium.breakdown,
      riders: result.premium.riders,
      sumInsured: result.sumInsured,
      input,
      droppedRiders,
      newEndDate: iso(addYears(policy.endDate, 1)),
    };
  }

  async function applyPayment(data, ctx) {
    if (data.purpose === 'NEW_POLICY') return issueFromPayment(data, ctx);
    const policy = await load(data.policyId, {});

    if (data.purpose === 'PREMIUM') {
      const next = nextDueAfter(policy.nextDueDate || policy.startDate, policy.paymentFrequency, policy.endDate);
      await prisma.$transaction([
        prisma.policy.update({ where: { id: policy.id }, data: { nextDueDate: next, status: 'ACTIVE' } }),
        prisma.policyEvent.create({
          data: { policyId: policy.id, eventType: 'PREMIUM_PAID', details: { paymentId: data.paymentId, amount: data.amount, nextDueDate: iso(next) } },
        }),
      ]);
      return;
    }

    if (data.purpose === 'RENEWAL') {
      const priced = await priceRenewal(policy, ctx).catch(() => null);
      const newEnd = addYears(policy.endDate, 1);
      await prisma.$transaction([
        prisma.policy.update({
          where: { id: policy.id },
          data: {
            endDate: newEnd,
            premiumAmount: data.amount,
            totalClaimedAmount: 0,
            currentPeriodPaymentId: data.paymentId,
            renewalCount: { increment: 1 },
            status: 'ACTIVE',
            ...(priced?.eligible && { quoteInput: priced.input, riders: priced.riders, ...(priced.sumInsured && { sumInsured: priced.sumInsured }) }),
          },
        }),
        prisma.policyEvent.create({
          data: { policyId: policy.id, eventType: 'RENEWED', details: { paymentId: data.paymentId, amount: data.amount, newEndDate: iso(newEnd) } },
        }),
      ]);
      await events.publish(
        'policy.renewed',
        { policyId: policy.id, policyNumber: policy.policyNumber, newEndDate: iso(newEnd), premiumAmount: data.amount },
        { recipient: recipientOf(policy), correlationId: ctx?.correlationId },
      );
    }
  }

  // ------------------------------------------------------------------ claims (claim.settled)
  async function applyClaimSettled(data) {
    const policy = await load(data.policyId, {});
    await prisma.$transaction([
      prisma.policy.update({
        where: { id: policy.id },
        data: {
          totalClaimedAmount: { increment: data.approvedAmount },
          ...(data.terminatesPolicy && { status: 'CLAIMED' }),
        },
      }),
      prisma.policyEvent.create({
        data: {
          policyId: policy.id,
          eventType: 'CLAIM_SETTLED',
          details: { claimId: data.claimId, claimNumber: data.claimNumber, amount: data.approvedAmount, terminatesPolicy: !!data.terminatesPolicy },
        },
      }),
    ]);
  }

  // ------------------------------------------------------------------ customer actions
  async function cancel(user, id, { reason }, { correlationId } = {}) {
    const policy = await loadFor(id, user);
    if (policy.userId !== user.id) throw new NotFoundError('Policy not found');
    if (!['ACTIVE', 'GRACE'].includes(policy.status)) {
      throw new BusinessRuleError('INVALID_STATUS', `A ${policy.status.toLowerCase()} policy cannot be cancelled`);
    }
    const { refundAmount, withinFreeLook } = computeRefund(policy, { freeLookDays: config.FREE_LOOK_DAYS });
    const now = new Date();
    await prisma.$transaction([
      prisma.policy.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: now, cancellationReason: reason } }),
      prisma.policyEvent.create({ data: { policyId: id, eventType: 'CANCELLED', details: { reason, refundAmount, withinFreeLook } } }),
    ]);
    await events.publish(
      'policy.cancelled',
      { policyId: id, policyNumber: policy.policyNumber, reason, paymentId: policy.currentPeriodPaymentId, refundAmount, withinFreeLook },
      { recipient: recipientOf(policy), correlationId },
    );
    return withRenewal(await load(id));
  }

  async function replaceNominees(user, id, nominees) {
    const policy = await loadFor(id, user);
    if (policy.userId !== user.id) throw new NotFoundError('Policy not found');
    if (!['ACTIVE', 'GRACE'].includes(policy.status)) throw new BusinessRuleError('INVALID_STATUS', 'Only active policies can be endorsed');
    const problems = nomineeProblems(policy.insuranceType, nominees);
    if (problems.length) throw new BusinessRuleError('NOMINEES_INVALID', problems[0], problems);
    await prisma.$transaction([
      prisma.nominee.deleteMany({ where: { policyId: id } }),
      prisma.nominee.createMany({ data: nominees.map((n) => ({ ...n, policyId: id, dateOfBirth: asDate(n.dateOfBirth) })) }),
      prisma.policyEvent.create({ data: { policyId: id, eventType: 'ENDORSED', details: { nominees: nominees.map((n) => n.fullName) } } }),
    ]);
    return withRenewal(await load(id));
  }

  async function openDocument(user, id) {
    const policy = await loadFor(id, user);
    if (!policy.documentBlobPath) throw new NotFoundError('The policy document is not available yet');
    const file = await storage.download(POLICY_CONTAINER, policy.documentBlobPath);
    return { fileName: `${policy.policyNumber}.pdf`, ...file };
  }

  async function list(where, { page, limit, status, insuranceType, q }) {
    const filter = {
      ...where,
      ...(status && { status }),
      ...(insuranceType && { insuranceType }),
      ...(q && { policyNumber: { contains: q, mode: 'insensitive' } }),
    };
    const [rows, total] = await Promise.all([
      prisma.policy.findMany({ where: filter, orderBy: { issuedAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.policy.count({ where: filter }),
    ]);
    return { data: rows.map(withRenewal), meta: { page, limit, total } };
  }

  // ------------------------------------------------------------------ internal
  async function getInternal(id) {
    const p = await load(id);
    return serializePolicy(p, {
      userEmail: p.userEmail,
      userName: p.userName,
      quoteInput: p.quoteInput,
      claimTypes: p.claimTypes || [],
      currentPeriodPaymentId: p.currentPeriodPaymentId,
    });
  }

  /** GET /internal/payables: the only source of truth for amounts (docs/BUSINESS_RULES.md §7). */
  async function payable({ purpose, applicationId, policyId, userId }, ctx) {
    if (purpose === 'NEW_POLICY') {
      if (!applicationId) return { payable: false, reason: 'applicationId is required' };
      const app = await prisma.policyApplication.findUnique({ where: { id: applicationId } });
      const result = applicationPayable(app, userId);
      if (!result.payable) return result;
      return {
        ...result,
        description: `First premium for ${app.productName} (${app.applicationNumber})`,
        userId,
        userEmail: app.userEmail,
        userName: app.userName,
      };
    }
    if (!policyId) return { payable: false, reason: 'policyId is required' };
    const policy = await prisma.policy.findUnique({ where: { id: policyId } });
    if (!policy || policy.userId !== userId) return { payable: false, reason: 'Policy not found' };
    const owner = { userId, userEmail: policy.userEmail, userName: policy.userName };

    if (purpose === 'PREMIUM') {
      const result = premiumPayable(policy, userId);
      if (!result.payable) return result;
      return { ...result, description: `Premium due ${iso(policy.nextDueDate)} for ${policy.policyNumber}`, ...owner };
    }
    const priced = await priceRenewal(policy, ctx);
    if (!priced.eligible) return { payable: false, reason: priced.reason };
    return { payable: true, amount: priced.amount, description: `Renewal of ${policy.policyNumber} until ${priced.newEndDate}`, ...owner };
  }

  return {
    applyPayment,
    applyClaimSettled,
    cancel,
    replaceNominees,
    openDocument,
    getInternal,
    payable,
    get: async (id, user) => withRenewal(await loadFor(id, user)),
    renewalQuote: async (id, user, ctx) => {
      const p = await loadFor(id, user);
      const { input: _i, riders: _r, sumInsured: _s, ...rest } = await priceRenewal(p, ctx);
      return rest;
    },
    listMine: (userId, q) => list({ userId }, q),
    listAll: (q) => list({}, q),
  };
}
