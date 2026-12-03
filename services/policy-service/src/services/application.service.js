import { BusinessRuleError, ConflictError, NotFoundError } from '@lifesure/common';
import { isStaff } from '@lifesure/auth';
import { nextNumber } from '../lib/prisma.js';
import { recipientOf } from '../lib/events.js';
import { serializeApplication } from '../lib/serializers.js';
import { addDays } from '../rules/dates.js';
import { STATUS_FOR_DECISION, preCheckProblems, underwrite } from '../rules/underwriting.js';
import { canTransition, r2 } from '../rules/policy-rules.js';

const OPEN_STATUSES = ['DRAFT', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'COMPLETED'];
const INCLUDE = { nominees: { orderBy: { createdAt: 'asc' } }, policy: { select: { id: true, policyNumber: true } } };
const asDate = (s) => new Date(`${s}T00:00:00Z`);

export function createApplicationService({ prisma, events, clients }) {
  async function load(id) {
    const app = await prisma.policyApplication.findUnique({ where: { id }, include: INCLUDE });
    if (!app) throw new NotFoundError('Application not found');
    return app;
  }

  /** Owner or staff; others get 404. */
  async function loadFor(id, user) {
    const app = await load(id);
    if (app.userId !== user.id && !isStaff(user)) throw new NotFoundError('Application not found');
    return app;
  }

  function assertTransition(app, to) {
    if (!canTransition(app.status, to)) {
      throw new BusinessRuleError('INVALID_STATUS', `Cannot change an application from ${app.status} to ${to}`);
    }
  }

  async function create(user, { quoteId }, { correlationId } = {}) {
    const quote = await clients.product.get(`/internal/quotes/${quoteId}`, { correlationId });
    if (quote.userId !== user.id) throw new NotFoundError('Quote not found');
    if (!quote.isValid) throw new BusinessRuleError('QUOTE_EXPIRED', `This quote is ${quote.status.toLowerCase()}. Please get a new quote`);
    const existing = await prisma.policyApplication.findFirst({ where: { quoteId, status: { in: OPEN_STATUSES } } });
    if (existing) throw new ConflictError(`Application ${existing.applicationNumber} already exists for this quote`);

    // Prefill the proposer from the profile (best effort)
    let proposerDetails = null;
    try {
      const u = await clients.user.get(`/internal/users/${user.id}`, { correlationId });
      const p = u.profile || {};
      proposerDetails = {
        fullName: u.name,
        dateOfBirth: p.dateOfBirth,
        gender: p.gender,
        email: u.email,
        phone: u.phone,
        addressLine1: p.addressLine1,
        city: p.city,
        state: p.state,
        pincode: p.pincode,
      };
    } catch {
      /* the customer fills it in */
    }

    const premium = quote.premium.instalmentAmount;
    const app = await prisma.policyApplication.create({
      data: {
        applicationNumber: await nextNumber(prisma, 'APP'),
        userId: user.id,
        userEmail: user.email || '',
        userName: user.name || '',
        quoteId,
        productCode: quote.productCode,
        productName: quote.productName,
        insuranceType: quote.type,
        sumInsured: quote.sumInsured,
        policyTermYears: quote.policyTermYears,
        paymentFrequency: quote.paymentFrequency,
        quotedPremium: premium,
        finalPremium: premium,
        quoteSnapshot: {
          quoteNumber: quote.quoteNumber,
          productVersion: quote.productVersion,
          input: quote.input,
          selectedRiders: quote.selectedRiders,
          premium: quote.premium,
        },
        proposerDetails,
        expiresAt: new Date(quote.validUntil),
      },
      include: INCLUDE,
    });
    return serializeApplication(app);
  }

  async function update(user, id, body) {
    const app = await loadFor(id, user);
    if (app.userId !== user.id) throw new NotFoundError('Application not found');
    if (app.status !== 'DRAFT') throw new BusinessRuleError('INVALID_STATUS', 'Only draft applications can be edited');

    await prisma.$transaction(async (tx) => {
      const data = {};
      if (body.proposerDetails) data.proposerDetails = { ...(app.proposerDetails || {}), ...body.proposerDetails };
      if (body.insuredDetails) data.insuredDetails = body.insuredDetails;
      if (body.declarations) data.declarations = body.declarations;
      if (Object.keys(data).length) await tx.policyApplication.update({ where: { id }, data });
      if (body.nominees) {
        await tx.nominee.deleteMany({ where: { applicationId: id } });
        if (body.nominees.length) {
          await tx.nominee.createMany({
            data: body.nominees.map((n) => ({ ...n, applicationId: id, dateOfBirth: asDate(n.dateOfBirth) })),
          });
        }
      }
    });
    return serializeApplication(await load(id));
  }

  async function submit(user, id, { correlationId } = {}) {
    const app = await loadFor(id, user);
    if (app.userId !== user.id) throw new NotFoundError('Application not found');
    if (app.status !== 'DRAFT') throw new BusinessRuleError('INVALID_STATUS', 'This application was already submitted');

    const owner = await clients.user.get(`/internal/users/${app.userId}`, { correlationId });
    const now = new Date();
    const problems = preCheckProblems(app, { kycStatus: owner.kycStatus, now });
    if (problems.length) {
      throw new BusinessRuleError(problems[0].code, problems[0].message, problems.map((p) => `${p.code}: ${p.message}`));
    }

    const { decision, reasons } = underwrite(app, now);
    const status = STATUS_FOR_DECISION[decision];
    const updated = await prisma.policyApplication.update({
      where: { id },
      data: {
        status,
        underwritingDecision: decision,
        underwritingReasons: reasons,
        submittedAt: now,
        ...(decision !== 'REFERRED' && { decidedAt: now }),
        ...(status === 'PAYMENT_PENDING' && { expiresAt: laterOf(app.expiresAt, addDays(now, 7)) }),
      },
      include: INCLUDE,
    });

    const opts = { recipient: recipientOf(updated), correlationId };
    await events.publish(
      'application.submitted',
      {
        applicationId: id,
        applicationNumber: app.applicationNumber,
        quoteId: app.quoteId,
        productCode: app.productCode,
        insuranceType: app.insuranceType,
      },
      opts,
    );
    await publishDecision(updated, opts);
    return serializeApplication(updated);
  }

  async function decide(admin, id, { decision, loadingPercent, notes }, { correlationId } = {}) {
    const app = await load(id);
    if (app.status !== 'UNDER_REVIEW') throw new BusinessRuleError('INVALID_STATUS', 'Only applications under review can be decided');
    const now = new Date();
    const approve = decision === 'APPROVE';
    const updated = await prisma.policyApplication.update({
      where: { id },
      data: approve
        ? {
            status: 'PAYMENT_PENDING',
            loadingPercent,
            finalPremium: r2(Number(app.quotedPremium) * (1 + loadingPercent / 100)),
            expiresAt: laterOf(app.expiresAt, addDays(now, 7)),
            decisionNotes: notes,
            decidedBy: admin.id,
            decidedAt: now,
          }
        : { status: 'REJECTED', decisionNotes: notes, decidedBy: admin.id, decidedAt: now },
      include: INCLUDE,
    });
    await publishDecision(updated, { recipient: recipientOf(updated), correlationId });
    return serializeApplication(updated);
  }

  async function publishDecision(app, opts) {
    const base = { applicationId: app.id, applicationNumber: app.applicationNumber };
    if (app.status === 'PAYMENT_PENDING') {
      await events.publish(
        'application.approved',
        {
          ...base,
          productCode: app.productCode,
          insuranceType: app.insuranceType,
          finalPremium: Number(app.finalPremium),
          loadingPercent: Number(app.loadingPercent),
          expiresAt: app.expiresAt,
        },
        opts,
      );
    } else if (app.status === 'UNDER_REVIEW') {
      await events.publish('application.referred', { ...base, reasons: app.underwritingReasons }, opts);
    } else if (app.status === 'REJECTED') {
      await events.publish('application.rejected', { ...base, reasons: app.underwritingReasons, notes: app.decisionNotes }, opts);
    }
  }

  async function cancel(user, id) {
    const app = await loadFor(id, user);
    if (app.userId !== user.id) throw new NotFoundError('Application not found');
    assertTransition(app, 'CANCELLED');
    const updated = await prisma.policyApplication.update({ where: { id }, data: { status: 'CANCELLED' }, include: INCLUDE });
    return serializeApplication(updated);
  }

  async function listMine(userId, { status, insuranceType, page, limit }) {
    return list({ userId, ...(status && { status }), ...(insuranceType && { insuranceType }) }, page, limit);
  }

  async function listAll({ status, insuranceType, page, limit }) {
    return list({ ...(status && { status }), ...(insuranceType && { insuranceType }) }, page, limit);
  }

  async function list(where, page, limit) {
    const [rows, total] = await Promise.all([
      prisma.policyApplication.findMany({ where, include: INCLUDE, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.policyApplication.count({ where }),
    ]);
    return { data: rows.map(serializeApplication), meta: { page, limit, total } };
  }

  return {
    create,
    update,
    submit,
    decide,
    cancel,
    listMine,
    listAll,
    get: async (id, user) => serializeApplication(await loadFor(id, user)),
    load,
  };
}

const laterOf = (a, b) => (new Date(a) > new Date(b) ? new Date(a) : new Date(b));
