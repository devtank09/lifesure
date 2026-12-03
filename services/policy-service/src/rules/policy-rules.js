// Payables, renewal window, refunds, renewal input (docs/BUSINESS_RULES.md §7, §9, §10). Pure functions.
import { addDays, addYears, daysBetween, toDateOnly } from './dates.js';

export const r2 = (x) => Math.round(x * 100) / 100;
export const ANNUAL_TYPES = ['HEALTH', 'PERSONAL_ACCIDENT', 'MOTOR'];

/** NEW_POLICY payable check. */
export function applicationPayable(app, userId, now = new Date()) {
  if (!app || app.userId !== userId) return { payable: false, reason: 'Application not found' };
  if (app.status !== 'PAYMENT_PENDING') return { payable: false, reason: `Application is ${app.status.toLowerCase()}` };
  if (new Date(app.expiresAt) < now) return { payable: false, reason: 'Application has expired' };
  return { payable: true, amount: Number(app.finalPremium) };
}

/** PREMIUM (term-life instalment) payable check. */
export function premiumPayable(policy, userId, now = new Date()) {
  if (!policy || policy.userId !== userId) return { payable: false, reason: 'Policy not found' };
  if (policy.insuranceType !== 'TERM_LIFE') return { payable: false, reason: 'Only term life policies have instalments' };
  if (!['ACTIVE', 'GRACE'].includes(policy.status)) return { payable: false, reason: `Policy is ${policy.status.toLowerCase()}` };
  if (!policy.nextDueDate) return { payable: false, reason: 'No premium is due' };
  if (toDateOnly(policy.nextDueDate) > addDays(toDateOnly(now), 30)) {
    return { payable: false, reason: 'The next premium is not due yet' };
  }
  return { payable: true, amount: Number(policy.premiumAmount) };
}

/** Renewal window: 30 days before end_date up to end_date, annual products, ACTIVE. */
export function renewalWindow(policy, now = new Date()) {
  if (!ANNUAL_TYPES.includes(policy.insuranceType)) return { eligible: false, reason: 'This policy type is not renewable' };
  if (policy.status !== 'ACTIVE') return { eligible: false, reason: `Policy is ${policy.status.toLowerCase()}` };
  const today = toDateOnly(now);
  const end = toDateOnly(policy.endDate);
  if (today > end) return { eligible: false, reason: 'The policy has ended' };
  if (today < addDays(end, -30)) return { eligible: false, reason: 'Renewal opens 30 days before the end date' };
  return { eligible: true };
}

/** Quote input for the renewal calculation (§10). */
export function renewalInput(insuranceType, quoteInput, { hadSettledClaim }) {
  const input = structuredClone(quoteInput);
  if (insuranceType === 'HEALTH') input.members = input.members.map((m) => ({ ...m, age: m.age + 1 }));
  if (insuranceType === 'PERSONAL_ACCIDENT') input.age += 1;
  if (insuranceType === 'MOTOR') {
    if (hadSettledClaim) {
      input.claimFreeYears = 0;
      input.claimInLastPolicyYear = true;
    } else {
      input.claimFreeYears = Math.min(5, (input.claimFreeYears || 0) + 1);
      input.claimInLastPolicyYear = false;
    }
  }
  return input;
}

/**
 * Refund on cancellation (§9). premium = amount paid for the current period.
 * Returns { refundAmount, withinFreeLook }.
 */
export function computeRefund(policy, { now = new Date(), freeLookDays = 15 } = {}) {
  const withinFreeLook = policy.renewalCount === 0 && daysBetween(policy.issuedAt, now) <= freeLookDays;
  const premium = Number(policy.premiumAmount);
  if (Number(policy.totalClaimedAmount) > 0) return { refundAmount: 0, withinFreeLook };
  if (withinFreeLook) return { refundAmount: premium, withinFreeLook };
  if (policy.insuranceType === 'TERM_LIFE') return { refundAmount: 0, withinFreeLook };

  const end = toDateOnly(policy.endDate);
  const periodStart = addDays(addYears(end, -1), 1);
  const periodDays = daysBetween(periodStart, end) + 1;
  const unusedDays = Math.max(0, daysBetween(now, end));
  return { refundAmount: r2((premium * unusedDays) / periodDays * 0.9), withinFreeLook };
}

/** Application status transitions allowed by the lifecycle (docs/DATA_MODEL.md §3). */
const APP_TRANSITIONS = {
  DRAFT: ['PAYMENT_PENDING', 'UNDER_REVIEW', 'REJECTED', 'CANCELLED', 'EXPIRED'],
  UNDER_REVIEW: ['PAYMENT_PENDING', 'REJECTED'],
  PAYMENT_PENDING: ['COMPLETED', 'EXPIRED', 'CANCELLED'],
};
export const canTransition = (from, to) => (APP_TRANSITIONS[from] || []).includes(to);

export const TYPE_CODE = { HEALTH: 'HLT', PERSONAL_ACCIDENT: 'PAC', TERM_LIFE: 'TRM', MOTOR: 'MOT' };

/** Claim types that end the policy when settled are decided by the Claims Service (terminatesPolicy flag). */
export const remainingSumInsured = (policy) => Math.max(0, r2(Number(policy.sumInsured) - Number(policy.totalClaimedAmount)));
