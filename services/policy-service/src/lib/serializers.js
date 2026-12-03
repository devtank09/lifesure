import { iso } from '../rules/dates.js';
import { remainingSumInsured } from '../rules/policy-rules.js';

const num = (d) => (d === null || d === undefined ? null : Number(d));

export const serializeNominee = (n) => ({
  id: n.id,
  fullName: n.fullName,
  relationship: n.relationship,
  dateOfBirth: iso(n.dateOfBirth),
  sharePercent: num(n.sharePercent),
  appointeeName: n.appointeeName,
});

export function serializeApplication(a) {
  return {
    id: a.id,
    applicationNumber: a.applicationNumber,
    userId: a.userId,
    quoteId: a.quoteId,
    productCode: a.productCode,
    productName: a.productName,
    insuranceType: a.insuranceType,
    status: a.status,
    sumInsured: num(a.sumInsured),
    policyTermYears: a.policyTermYears,
    paymentFrequency: a.paymentFrequency,
    quotedPremium: num(a.quotedPremium),
    loadingPercent: num(a.loadingPercent),
    finalPremium: num(a.finalPremium),
    quoteSnapshot: a.quoteSnapshot,
    proposerDetails: a.proposerDetails,
    insuredDetails: a.insuredDetails,
    declarations: a.declarations,
    nominees: (a.nominees || []).map(serializeNominee),
    underwritingDecision: a.underwritingDecision,
    underwritingReasons: a.underwritingReasons || [],
    decisionNotes: a.decisionNotes,
    submittedAt: a.submittedAt,
    decidedAt: a.decidedAt,
    expiresAt: a.expiresAt,
    createdAt: a.createdAt,
    ...(a.policy && { policyId: a.policy.id, policyNumber: a.policy.policyNumber }),
  };
}

export function serializePolicy(p, extra = {}) {
  return {
    id: p.id,
    policyNumber: p.policyNumber,
    applicationId: p.applicationId,
    userId: p.userId,
    productCode: p.productCode,
    productName: p.productName,
    insuranceType: p.insuranceType,
    status: p.status,
    sumInsured: num(p.sumInsured),
    premiumAmount: num(p.premiumAmount),
    paymentFrequency: p.paymentFrequency,
    startDate: iso(p.startDate),
    endDate: iso(p.endDate),
    nextDueDate: iso(p.nextDueDate),
    coverageDetails: p.coverageDetails,
    riders: p.riders || [],
    totalClaimedAmount: num(p.totalClaimedAmount),
    remainingSumInsured: remainingSumInsured(p),
    hasDocument: Boolean(p.documentBlobPath),
    issuedAt: p.issuedAt,
    cancelledAt: p.cancelledAt,
    cancellationReason: p.cancellationReason,
    ...(p.nominees && { nominees: p.nominees.map(serializeNominee) }),
    ...(p.events && {
      history: p.events.map((e) => ({ eventType: e.eventType, details: e.details, createdAt: e.createdAt })),
    }),
    ...extra,
  };
}
