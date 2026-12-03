// Pure claim rules (docs/BUSINESS_RULES.md §8). No I/O: easy to unit test.

const DAY = 24 * 60 * 60 * 1000;
const L = 100_000;
const CR = 10_000_000;

export const FINAL_STATUSES = ['SETTLED', 'REJECTED', 'WITHDRAWN'];
export const STAFF_ONLY_TYPES = ['DEATH', 'ACCIDENTAL_DEATH', 'ACCIDENTAL_DEATH_BENEFIT'];

/**
 * Claim types per insurance type.
 *   cap(policy) -> maximum claimable; useRemaining: also capped by remaining sum insured
 *   requiresRider / requiresCover: product options the policy must have
 */
export const CLAIM_TYPES = {
  HEALTH: {
    HOSPITALIZATION: { cap: (p) => p.sumInsured, useRemaining: true, docs: ['DISCHARGE_SUMMARY', 'HOSPITAL_BILL', 'PRESCRIPTION'] },
    DAY_CARE: { cap: (p) => p.sumInsured, useRemaining: true, docs: ['HOSPITAL_BILL', 'PRESCRIPTION'] },
  },
  PERSONAL_ACCIDENT: {
    ACCIDENTAL_DEATH: {
      cap: (p) => p.sumInsured,
      useRemaining: true,
      terminates: true,
      docs: ['DEATH_CERTIFICATE', 'POLICE_REPORT', 'NOMINEE_ID_PROOF'],
    },
    PERMANENT_DISABILITY: {
      cap: (p) => p.sumInsured,
      useRemaining: true,
      terminates: true,
      docs: ['DISABILITY_CERTIFICATE', 'MEDICAL_REPORT', 'POLICE_REPORT'],
    },
    TEMPORARY_DISABILITY: {
      requiresRider: 'TEMPORARY_DISABILITY',
      cap: (p) => p.sumInsured * 0.01 * 100, // 1% of SI per week, max 100 weeks
      useRemaining: true,
      docs: ['MEDICAL_REPORT', 'EMPLOYER_LETTER'],
    },
    ACCIDENT_MEDICAL_EXPENSES: {
      requiresRider: 'MEDICAL_EXPENSES',
      cap: (p) => p.sumInsured * 0.1,
      useRemaining: true,
      docs: ['HOSPITAL_BILL', 'MEDICAL_REPORT'],
    },
    HOSPITAL_CASH: { requiresRider: 'HOSPITAL_CASH', cap: () => 1000 * 30, docs: ['DISCHARGE_SUMMARY'] },
  },
  TERM_LIFE: {
    DEATH: {
      cap: (p) => p.sumInsured,
      useRemaining: true,
      terminates: true,
      docs: ['DEATH_CERTIFICATE', 'NOMINEE_ID_PROOF', 'MEDICAL_RECORDS'],
    },
    ACCIDENTAL_DEATH_BENEFIT: {
      requiresRider: 'ACCIDENTAL_DEATH_BENEFIT',
      cap: (p) => Math.min(p.sumInsured, 1 * CR),
      terminates: true,
      docs: ['DEATH_CERTIFICATE', 'POLICE_REPORT'],
    },
    CRITICAL_ILLNESS: {
      requiresRider: 'CRITICAL_ILLNESS',
      cap: (p) => Math.min(p.sumInsured, 25 * L),
      docs: ['DIAGNOSIS_REPORT', 'MEDICAL_RECORDS'],
    },
  },
  MOTOR: {
    OWN_DAMAGE: {
      requiresCover: 'COMPREHENSIVE',
      cap: (p) => p.sumInsured,
      useRemaining: true,
      docs: ['VEHICLE_PHOTOS', 'REPAIR_ESTIMATE', 'DRIVING_LICENSE', 'RC_COPY'],
    },
    THEFT: {
      requiresCover: 'COMPREHENSIVE',
      cap: (p) => p.sumInsured,
      useRemaining: true,
      terminates: true,
      docs: ['FIR', 'RC_COPY', 'NON_TRACEABLE_REPORT'],
    },
    THIRD_PARTY: { cap: () => 750_000, docs: ['FIR', 'DRIVING_LICENSE', 'RC_COPY'] },
  },
};

export const DOC_TYPES = [
  ...new Set(Object.values(CLAIM_TYPES).flatMap((types) => Object.values(types).flatMap((t) => t.docs))),
  'OTHER',
].sort();

export const ALL_CLAIM_TYPES = [...new Set(Object.values(CLAIM_TYPES).flatMap((t) => Object.keys(t)))];

export const claimDefinition = (insuranceType, claimType) => CLAIM_TYPES[insuranceType]?.[claimType];

const round2 = (n) => Math.round(n * 100) / 100;
const asDate = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);
const todayUtc = (now = new Date()) => asDate(now.toISOString());

/** Why `claimType` is not available on this policy (null if it is). Ignores who is filing. */
export function claimTypeUnavailableReason(policy, claimType) {
  const def = claimDefinition(policy.insuranceType, claimType);
  if (!def) return `${claimType} is not a valid claim type for ${policy.insuranceType.toLowerCase().replace('_', ' ')} policies`;
  if (Array.isArray(policy.claimTypes) && policy.claimTypes.length && !policy.claimTypes.includes(claimType)) {
    return `${claimType} is not covered by this product`;
  }
  if (def.requiresRider && !(policy.riders || []).some((r) => r.code === def.requiresRider)) {
    return `${claimType} requires the ${def.requiresRider.toLowerCase().replaceAll('_', ' ')} rider`;
  }
  if (def.requiresCover && policy.quoteInput?.coverType !== def.requiresCover) {
    return `${claimType} requires ${def.requiresCover.toLowerCase()} cover`;
  }
  return null;
}

/** Maximum claimable amount for this claim type on this policy. */
export function claimCap(policy, claimType) {
  const def = claimDefinition(policy.insuranceType, claimType);
  let cap = def.cap(policy);
  if (def.useRemaining && policy.remainingSumInsured !== undefined && policy.remainingSumInsured !== null) {
    cap = Math.min(cap, Number(policy.remainingSumInsured));
  }
  return round2(Math.max(cap, 0));
}

/** Claim types the policy supports, with documents and caps (GET /api/claims/types). */
export function allowedClaimTypes(policy) {
  return Object.entries(CLAIM_TYPES[policy.insuranceType] || {})
    .filter(([type]) => !claimTypeUnavailableReason(policy, type))
    .map(([type, def]) => ({
      claimType: type,
      requiredDocuments: def.docs,
      staffOnly: STAFF_ONLY_TYPES.includes(type),
      cap: claimCap(policy, type),
      terminatesPolicy: !!def.terminates,
    }));
}

/**
 * All reasons a new claim cannot be filed (empty array = OK).
 * actor: { isStaff, onBehalfOfNominee }
 */
export function newClaimReasons({ policy, claimType, incidentDate, claimedAmount, typeDetails = {}, actor, now = new Date() }) {
  const reasons = [];
  const today = todayUtc(now);
  const incident = asDate(incidentDate);
  const start = asDate(policy.startDate);
  const end = asDate(policy.endDate);

  // 1. Policy status
  const statusOk =
    ['ACTIVE', 'GRACE'].includes(policy.status) || (policy.status === 'EXPIRED' && incident >= start && incident <= end);
  if (!statusOk) reasons.push(`Claims cannot be filed on a ${policy.status.toLowerCase()} policy`);

  // 2. Incident date inside the policy period and not in the future
  if (incident > today) reasons.push('The incident date cannot be in the future');
  else if (incident < start || incident > end) reasons.push('The incident date must be within the policy period');

  // 3. Filing window
  if (today - incident > 90 * DAY) reasons.push('Claims must be filed within 90 days of the incident');

  // 4. Claim type
  const typeReason = claimTypeUnavailableReason(policy, claimType);
  if (typeReason) reasons.push(typeReason);

  // 5. Who may file
  if (STAFF_ONLY_TYPES.includes(claimType) && !(actor.isStaff && actor.onBehalfOfNominee)) {
    reasons.push(`${claimType} claims are filed by LifeSure staff on behalf of the nominee`);
  }
  if (actor.isStaff && !actor.onBehalfOfNominee) {
    reasons.push('Staff can only file claims on behalf of a nominee (set onBehalfOfNominee)');
  }

  // 6. Amount
  if (!typeReason) {
    const cap = claimCap(policy, claimType);
    if (claimedAmount > cap) reasons.push(`The claimed amount cannot exceed ₹${cap.toLocaleString('en-IN')}`);
  }

  // 7. Health waiting period (first 30 days, accidents excepted)
  if (policy.insuranceType === 'HEALTH' && incident < new Date(start.getTime() + 30 * DAY) && !typeDetails.isAccident) {
    reasons.push('Health claims are not covered in the first 30 days of the policy, except accidents');
  }
  return reasons;
}

// ---------- status machine (docs/DATA_MODEL.md §5 "Claim lifecycle")
export const TRANSITIONS = {
  SUBMITTED: ['UNDER_REVIEW', 'WITHDRAWN'],
  UNDER_REVIEW: ['INFO_REQUESTED', 'APPROVED', 'REJECTED'],
  INFO_REQUESTED: ['UNDER_REVIEW', 'WITHDRAWN'],
  APPROVED: ['SETTLED'],
  REJECTED: [],
  SETTLED: [],
  WITHDRAWN: [],
};

export const requiredDocuments = (claim) => claimDefinition(claim.insuranceType, claim.claimType)?.docs ?? [];

export function missingDocuments(claim, documents) {
  const have = new Set(documents.map((d) => d.docType));
  return requiredDocuments(claim).filter((d) => !have.has(d));
}

/**
 * Returns null if the change is allowed, otherwise { reason, message }.
 * change: { toStatus, note, approvedAmount, rejectionReason }
 */
export function statusChangeProblem(claim, documents, change) {
  const { toStatus } = change;
  if (!TRANSITIONS[claim.status]?.includes(toStatus)) {
    return { reason: 'INVALID_TRANSITION', message: `A ${claim.status} claim cannot move to ${toStatus}` };
  }
  if (toStatus === 'APPROVED') {
    const missing = missingDocuments(claim, documents);
    if (missing.length) {
      return { reason: 'MISSING_DOCUMENTS', message: `Required documents missing: ${missing.join(', ')}` };
    }
    const amount = Number(change.approvedAmount);
    if (!(amount > 0)) return { reason: 'APPROVED_AMOUNT_REQUIRED', message: 'An approved amount is required' };
    if (amount > Number(claim.claimedAmount)) {
      return { reason: 'APPROVED_AMOUNT_TOO_HIGH', message: 'The approved amount cannot exceed the claimed amount' };
    }
  }
  if (toStatus === 'REJECTED' && !change.rejectionReason?.trim()) {
    return { reason: 'REJECTION_REASON_REQUIRED', message: 'A rejection reason is required' };
  }
  if (toStatus === 'INFO_REQUESTED' && !change.note?.trim()) {
    return { reason: 'NOTE_REQUIRED', message: 'Say what information is needed' };
  }
  return null;
}

/** XXXXXX1234 */
export function maskAccountNumber(accountNumber) {
  if (!accountNumber) return accountNumber;
  return `XXXXXX${String(accountNumber).slice(-4)}`;
}
