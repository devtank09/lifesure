import { describe, it, expect } from 'vitest';
import { preCheckProblems, underwrite, nomineeProblems, quoteMismatchProblems } from '../../src/rules/underwriting.js';
import {
  applicationPayable,
  canTransition,
  computeRefund,
  premiumPayable,
  renewalInput,
  renewalWindow,
} from '../../src/rules/policy-rules.js';
import { addMonths, endDateFor, iso, nextDueAfter } from '../../src/rules/dates.js';

const NOW = new Date('2026-12-01T10:00:00Z');

const termApp = (over = {}) => ({
  insuranceType: 'TERM_LIFE',
  sumInsured: 10_000_000,
  expiresAt: '2026-12-20T00:00:00Z',
  quoteSnapshot: { input: { age: 30, gender: 'MALE', smoker: false } },
  proposerDetails: {
    fullName: 'Asha Rao',
    dateOfBirth: '1996-05-14',
    gender: 'FEMALE',
    email: 'a@b.com',
    phone: '9876543210',
    addressLine1: '12 MG Road',
    city: 'Pune',
    state: 'MH',
    pincode: '411001',
  },
  insuredDetails: { fullName: 'Asha Rao', dateOfBirth: '1996-05-14', gender: 'FEMALE' },
  nominees: [{ fullName: 'Vikram Rao', relationship: 'SPOUSE', dateOfBirth: '1990-02-20', sharePercent: 100 }],
  declarations: {},
  ...over,
});

describe('submission pre-checks (BUSINESS_RULES §6)', () => {
  it('passes a complete term life application', () => {
    expect(preCheckProblems(termApp(), { kycStatus: 'VERIFIED', now: NOW })).toEqual([]);
  });

  it('requires verified KYC and an unexpired quote', () => {
    const codes = preCheckProblems(termApp({ expiresAt: '2026-11-01T00:00:00Z' }), { kycStatus: 'NOT_STARTED', now: NOW }).map(
      (p) => p.code,
    );
    expect(codes).toEqual(['KYC_NOT_VERIFIED', 'QUOTE_EXPIRED']);
  });

  it('reports missing sections', () => {
    const codes = preCheckProblems(termApp({ proposerDetails: { fullName: 'A' }, declarations: null }), {
      kycStatus: 'VERIFIED',
      now: NOW,
    });
    expect(codes.every((p) => p.code === 'INCOMPLETE_APPLICATION')).toBe(true);
    expect(codes).toHaveLength(2);
  });

  it('nominee rules: required, shares = 100, minors need an appointee', () => {
    expect(nomineeProblems('TERM_LIFE', [], NOW)).toContain('At least one nominee is required');
    expect(nomineeProblems('HEALTH', [], NOW)).toEqual([]);
    expect(
      nomineeProblems('TERM_LIFE', [{ fullName: 'A', dateOfBirth: '1990-01-01', sharePercent: 60 }], NOW)[0],
    ).toMatch(/add up to 100/);
    expect(
      nomineeProblems('TERM_LIFE', [{ fullName: 'Kid', dateOfBirth: '2018-01-01', sharePercent: 100 }], NOW)[0],
    ).toMatch(/appointee/);
  });

  it('detects quote mismatch beyond ±1 year', () => {
    expect(quoteMismatchProblems(termApp(), NOW)).toEqual([]);
    expect(quoteMismatchProblems(termApp({ insuredDetails: { dateOfBirth: '1980-01-01' } }), NOW)[0]).toMatch(/Age differs/);
    const health = {
      insuranceType: 'HEALTH',
      quoteSnapshot: { input: { members: [{ relationship: 'SELF', age: 34 }] } },
      insuredDetails: { members: [{ relationship: 'SPOUSE', dateOfBirth: '1992-05-14' }] },
    };
    expect(quoteMismatchProblems(health, NOW)[0]).toMatch(/relationship/);
  });
});

describe('underwriting rules', () => {
  it('auto-approves a clean application', () => {
    expect(underwrite(termApp(), NOW)).toEqual({ decision: 'AUTO_APPROVED', reasons: [] });
  });

  it('declines on a decline rule even if refer rules fire', () => {
    const r = underwrite(termApp({ declarations: { TERMINAL_ILLNESS: true, MEDICAL_HISTORY: true } }), NOW);
    expect(r.decision).toBe('DECLINED');
    expect(r.reasons).toEqual(['TL_TERMINAL_ILLNESS', 'TL_MEDICAL_HISTORY']);
  });

  it('refers high sum assured and older high cover', () => {
    expect(underwrite(termApp({ sumInsured: 30_000_000 }), NOW).reasons).toContain('TL_HIGH_SUM_ASSURED');
    const older = termApp({ sumInsured: 15_000_000, quoteSnapshot: { input: { age: 52 } } });
    expect(underwrite(older, NOW).reasons).toContain('TL_AGE_SUM_ASSURED');
  });

  it('health: heart disease and senior PED are referred', () => {
    const app = {
      insuranceType: 'HEALTH',
      sumInsured: 500_000,
      quoteSnapshot: {
        input: {
          members: [
            { relationship: 'SELF', age: 58, preExistingConditions: ['DIABETES'] },
            { relationship: 'SPOUSE', age: 50, preExistingConditions: ['HEART_DISEASE'] },
          ],
        },
      },
      declarations: { HOSPITALIZED_LAST_2_YEARS: true },
    };
    expect(underwrite(app, NOW)).toEqual({
      decision: 'REFERRED',
      reasons: ['HLT_HEART_DISEASE', 'HLT_SENIOR_PED', 'HLT_RECENT_HOSPITALIZATION'],
    });
  });

  it('motor: commercial use declines, old comprehensive vehicle refers', () => {
    const motor = (input, declarations = {}) => ({ insuranceType: 'MOTOR', sumInsured: 0, quoteSnapshot: { input }, declarations });
    expect(underwrite(motor({}, { COMMERCIAL_USE: true }), NOW).decision).toBe('DECLINED');
    expect(underwrite(motor({ coverType: 'COMPREHENSIVE', registrationDate: '2014-01-01' }), NOW).reasons).toEqual([
      'MOT_OLD_VEHICLE',
    ]);
    expect(underwrite(motor({}, { CLAIMS_LAST_3_YEARS: 3 }), NOW).reasons).toEqual(['MOT_MANY_CLAIMS']);
  });

  it('PA: high sum insured refers, hazardous sports declines', () => {
    const pa = (si, d = {}) => ({ insuranceType: 'PERSONAL_ACCIDENT', sumInsured: si, quoteSnapshot: { input: {} }, declarations: d });
    expect(underwrite(pa(10_000_000), NOW).reasons).toEqual(['PA_HIGH_SUM_INSURED']);
    expect(underwrite(pa(500_000, { HAZARDOUS_SPORTS_PROFESSIONAL: true }), NOW).decision).toBe('DECLINED');
  });
});

describe('dates (BUSINESS_RULES §7)', () => {
  it('end date = start + term − 1 day', () => {
    expect(iso(endDateFor(new Date('2026-12-01'), 1))).toBe('2027-11-30');
    expect(iso(endDateFor(new Date('2026-12-01'), 30))).toBe('2056-11-30');
  });

  it('next due dates by frequency, clamped to month end, null after end', () => {
    expect(iso(nextDueAfter(new Date('2026-12-01'), 'MONTHLY', new Date('2056-11-30')))).toBe('2027-01-01');
    expect(iso(nextDueAfter(new Date('2026-12-01'), 'QUARTERLY', new Date('2056-11-30')))).toBe('2027-03-01');
    expect(iso(addMonths(new Date('2027-01-31'), 1))).toBe('2027-02-28');
    expect(nextDueAfter(new Date('2056-11-01'), 'ANNUAL', new Date('2056-11-30'))).toBeNull();
  });
});

describe('payables', () => {
  const app = { userId: 'u1', status: 'PAYMENT_PENDING', expiresAt: '2026-12-20T00:00:00Z', finalPremium: '4734.75' };
  it('NEW_POLICY: only the owner, only PAYMENT_PENDING, not expired', () => {
    expect(applicationPayable(app, 'u1', NOW)).toEqual({ payable: true, amount: 4734.75 });
    expect(applicationPayable(app, 'u2', NOW).payable).toBe(false);
    expect(applicationPayable({ ...app, status: 'DRAFT' }, 'u1', NOW).reason).toMatch(/draft/);
    expect(applicationPayable({ ...app, expiresAt: '2026-11-01' }, 'u1', NOW).reason).toMatch(/expired/);
  });

  it('PREMIUM: term life due within 30 days', () => {
    const p = { userId: 'u1', insuranceType: 'TERM_LIFE', status: 'ACTIVE', nextDueDate: new Date('2026-12-20'), premiumAmount: '1003.95' };
    expect(premiumPayable(p, 'u1', NOW)).toEqual({ payable: true, amount: 1003.95 });
    expect(premiumPayable({ ...p, nextDueDate: new Date('2027-03-01') }, 'u1', NOW).payable).toBe(false);
    expect(premiumPayable({ ...p, insuranceType: 'HEALTH' }, 'u1', NOW).payable).toBe(false);
  });

  it('RENEWAL window: last 30 days, annual products only', () => {
    const p = { insuranceType: 'MOTOR', status: 'ACTIVE', endDate: new Date('2026-12-20') };
    expect(renewalWindow(p, NOW).eligible).toBe(true);
    expect(renewalWindow({ ...p, endDate: new Date('2027-06-01') }, NOW).reason).toMatch(/opens 30 days/);
    expect(renewalWindow({ ...p, insuranceType: 'TERM_LIFE' }, NOW).eligible).toBe(false);
  });
});

describe('renewal input (§10)', () => {
  it('health/PA ages +1; motor NCB steps up or resets after a claim', () => {
    expect(renewalInput('PERSONAL_ACCIDENT', { age: 30 }, { hadSettledClaim: false }).age).toBe(31);
    expect(renewalInput('HEALTH', { members: [{ age: 6 }] }, {}).members[0].age).toBe(7);
    expect(renewalInput('MOTOR', { claimFreeYears: 5 }, { hadSettledClaim: false }).claimFreeYears).toBe(5);
    expect(renewalInput('MOTOR', { claimFreeYears: 2 }, { hadSettledClaim: false }).claimFreeYears).toBe(3);
    expect(renewalInput('MOTOR', { claimFreeYears: 2 }, { hadSettledClaim: true })).toMatchObject({
      claimFreeYears: 0,
      claimInLastPolicyYear: true,
    });
  });
});

describe('refunds (§9)', () => {
  const base = {
    insuranceType: 'MOTOR',
    premiumAmount: '22557.99',
    totalClaimedAmount: '0',
    renewalCount: 0,
    issuedAt: new Date('2026-11-25T00:00:00Z'),
    endDate: new Date('2027-11-24'),
  };
  it('full refund within free-look', () => {
    expect(computeRefund(base, { now: NOW })).toEqual({ refundAmount: 22557.99, withinFreeLook: true });
  });
  it('pro-rata × 0.9 after free-look for annual products', () => {
    const p = { ...base, issuedAt: new Date('2026-06-01'), endDate: new Date('2027-05-31') };
    // 181 unused days of 365
    expect(computeRefund(p, { now: NOW }).refundAmount).toBe(10067.66) // 22,557.99 × 181/365 × 0.9;
  });
  it('no refund after a settled claim or for term life after free-look', () => {
    expect(computeRefund({ ...base, totalClaimedAmount: '1000' }, { now: NOW }).refundAmount).toBe(0);
    expect(computeRefund({ ...base, insuranceType: 'TERM_LIFE', issuedAt: new Date('2026-01-01') }, { now: NOW }).refundAmount).toBe(0);
  });
});

describe('application lifecycle', () => {
  it('allows only documented transitions', () => {
    expect(canTransition('DRAFT', 'CANCELLED')).toBe(true);
    expect(canTransition('PAYMENT_PENDING', 'COMPLETED')).toBe(true);
    expect(canTransition('UNDER_REVIEW', 'CANCELLED')).toBe(false);
    expect(canTransition('COMPLETED', 'CANCELLED')).toBe(false);
  });
});
