import { describe, it, expect } from 'vitest';
import {
  allowedClaimTypes,
  claimCap,
  maskAccountNumber,
  missingDocuments,
  newClaimReasons,
  statusChangeProblem,
} from '../../src/rules.js';

const NOW = new Date('2026-12-01T10:00:00Z');
const customer = { isStaff: false, onBehalfOfNominee: false };
const staff = { isStaff: true, onBehalfOfNominee: true };

const health = {
  insuranceType: 'HEALTH',
  status: 'ACTIVE',
  sumInsured: 1_000_000,
  remainingSumInsured: 800_000,
  startDate: '2026-06-01',
  endDate: '2027-05-31',
  riders: [],
  claimTypes: ['HOSPITALIZATION', 'DAY_CARE'],
};
const term = {
  insuranceType: 'TERM_LIFE',
  status: 'ACTIVE',
  sumInsured: 50_000_000,
  remainingSumInsured: 50_000_000,
  startDate: '2025-01-01',
  endDate: '2055-12-31',
  riders: [{ code: 'ACCIDENTAL_DEATH_BENEFIT' }],
  claimTypes: ['DEATH', 'ACCIDENTAL_DEATH_BENEFIT', 'CRITICAL_ILLNESS'],
};
const motorTp = {
  insuranceType: 'MOTOR',
  status: 'ACTIVE',
  sumInsured: 0,
  remainingSumInsured: 0,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  riders: [],
  quoteInput: { coverType: 'THIRD_PARTY' },
  claimTypes: ['OWN_DAMAGE', 'THEFT', 'THIRD_PARTY'],
};
const pa = {
  insuranceType: 'PERSONAL_ACCIDENT',
  status: 'ACTIVE',
  sumInsured: 2_500_000,
  remainingSumInsured: 2_500_000,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  riders: [{ code: 'HOSPITAL_CASH' }],
  claimTypes: ['ACCIDENTAL_DEATH', 'PERMANENT_DISABILITY', 'TEMPORARY_DISABILITY', 'ACCIDENT_MEDICAL_EXPENSES', 'HOSPITAL_CASH'],
};

const reasons = (overrides) =>
  newClaimReasons({
    policy: health,
    claimType: 'HOSPITALIZATION',
    incidentDate: '2026-11-20',
    claimedAmount: 50_000,
    typeDetails: {},
    actor: customer,
    now: NOW,
    ...overrides,
  });

describe('claim types per policy', () => {
  it('requires the rider or cover type', () => {
    expect(allowedClaimTypes(term).map((t) => t.claimType)).toEqual(['DEATH', 'ACCIDENTAL_DEATH_BENEFIT']);
    expect(allowedClaimTypes(motorTp).map((t) => t.claimType)).toEqual(['THIRD_PARTY']);
    expect(allowedClaimTypes(pa).map((t) => t.claimType)).toEqual([
      'ACCIDENTAL_DEATH',
      'PERMANENT_DISABILITY',
      'HOSPITAL_CASH',
    ]);
  });

  it('marks death claims as staff-only and lists required documents', () => {
    const death = allowedClaimTypes(term).find((t) => t.claimType === 'DEATH');
    expect(death.staffOnly).toBe(true);
    expect(death.terminatesPolicy).toBe(true);
    expect(death.requiredDocuments).toContain('DEATH_CERTIFICATE');
  });

  it('caps amounts', () => {
    expect(claimCap(health, 'HOSPITALIZATION')).toBe(800_000); // remaining SI
    expect(claimCap(term, 'ACCIDENTAL_DEATH_BENEFIT')).toBe(10_000_000); // min(SA, 1Cr)
    expect(claimCap(motorTp, 'THIRD_PARTY')).toBe(750_000);
    expect(claimCap(pa, 'HOSPITAL_CASH')).toBe(30_000);
  });
});

describe('new claim rules', () => {
  it('accepts a valid hospitalisation claim', () => {
    expect(reasons()).toEqual([]);
  });

  it('rejects incidents outside the period, in the future or older than 90 days', () => {
    expect(reasons({ incidentDate: '2026-05-01' }).join()).toContain('within the policy period');
    expect(reasons({ incidentDate: '2026-12-05' }).join()).toContain('cannot be in the future');
    expect(reasons({ incidentDate: '2026-08-01' }).join()).toContain('within 90 days');
  });

  it('applies the 30-day health waiting period except accidents', () => {
    const early = { policy: { ...health, startDate: '2026-11-10', endDate: '2027-11-09' }, incidentDate: '2026-11-20' };
    expect(reasons(early).join()).toContain('first 30 days');
    expect(reasons({ ...early, typeDetails: { isAccident: true } })).toEqual([]);
  });

  it('rejects amounts above the cap', () => {
    expect(reasons({ claimedAmount: 900_000 }).join()).toContain('cannot exceed');
  });

  it('rejects inactive policies but allows expired ones for incidents inside the period', () => {
    expect(reasons({ policy: { ...health, status: 'CANCELLED' } }).join()).toContain('cancelled policy');
    expect(reasons({ policy: { ...health, status: 'EXPIRED' } })).toEqual([]);
  });

  it('death claims: staff on behalf of the nominee only', () => {
    const base = { policy: term, claimType: 'DEATH', incidentDate: '2026-11-01', claimedAmount: 50_000_000 };
    expect(reasons(base).join()).toContain('filed by LifeSure staff');
    expect(reasons({ ...base, actor: staff })).toEqual([]);
    expect(reasons({ ...base, actor: { isStaff: true, onBehalfOfNominee: false } }).join()).toContain('onBehalfOfNominee');
  });

  it('rejects claim types missing the rider / cover', () => {
    expect(reasons({ policy: motorTp, claimType: 'OWN_DAMAGE', incidentDate: '2026-11-20' }).join()).toContain(
      'comprehensive cover',
    );
    expect(reasons({ policy: pa, claimType: 'TEMPORARY_DISABILITY', incidentDate: '2026-11-20' }).join()).toContain(
      'temporary disability rider',
    );
    expect(reasons({ claimType: 'THEFT' }).join()).toContain('not a valid claim type');
  });
});

describe('status machine', () => {
  const claim = { status: 'UNDER_REVIEW', insuranceType: 'HEALTH', claimType: 'DAY_CARE', claimedAmount: 40_000 };
  const docs = [{ docType: 'HOSPITAL_BILL' }, { docType: 'PRESCRIPTION' }];

  it('blocks invalid transitions', () => {
    expect(statusChangeProblem({ ...claim, status: 'SUBMITTED' }, docs, { toStatus: 'APPROVED', approvedAmount: 1 }).reason).toBe(
      'INVALID_TRANSITION',
    );
    expect(statusChangeProblem({ ...claim, status: 'SETTLED' }, docs, { toStatus: 'UNDER_REVIEW' }).reason).toBe(
      'INVALID_TRANSITION',
    );
  });

  it('requires all documents before approval', () => {
    const p = statusChangeProblem(claim, [docs[0]], { toStatus: 'APPROVED', approvedAmount: 1000 });
    expect(p.reason).toBe('MISSING_DOCUMENTS');
    expect(missingDocuments(claim, [docs[0]])).toEqual(['PRESCRIPTION']);
  });

  it('approved amount must be positive and at most the claimed amount', () => {
    expect(statusChangeProblem(claim, docs, { toStatus: 'APPROVED' }).reason).toBe('APPROVED_AMOUNT_REQUIRED');
    expect(statusChangeProblem(claim, docs, { toStatus: 'APPROVED', approvedAmount: 50_000 }).reason).toBe(
      'APPROVED_AMOUNT_TOO_HIGH',
    );
    expect(statusChangeProblem(claim, docs, { toStatus: 'APPROVED', approvedAmount: 35_000 })).toBeNull();
  });

  it('rejection needs a reason, info request needs a note', () => {
    expect(statusChangeProblem(claim, docs, { toStatus: 'REJECTED' }).reason).toBe('REJECTION_REASON_REQUIRED');
    expect(statusChangeProblem(claim, docs, { toStatus: 'INFO_REQUESTED' }).reason).toBe('NOTE_REQUIRED');
    expect(statusChangeProblem(claim, docs, { toStatus: 'INFO_REQUESTED', note: 'Send bills' })).toBeNull();
  });

  it('approved claims can be settled', () => {
    expect(statusChangeProblem({ ...claim, status: 'APPROVED' }, docs, { toStatus: 'SETTLED' })).toBeNull();
  });
});

describe('masking', () => {
  it('shows only the last 4 digits', () => {
    expect(maskAccountNumber('123456789012')).toBe('XXXXXX9012');
  });
});
