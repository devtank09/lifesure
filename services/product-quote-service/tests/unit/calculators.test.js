import { describe, it, expect } from 'vitest';
import { calculateQuote } from '../../src/calculators/index.js';
import { calculateIdv } from '../../src/calculators/motor.calculator.js';
import { PRODUCTS } from '../../src/seed/products.data.js';

const product = (type) => structuredClone(PRODUCTS.find((p) => p.type === type));
const ASOF = new Date('2026-12-01T00:00:00Z');

/** Expects a 422 NOT_ELIGIBLE whose reasons contain `fragment`. */
function expectIneligible(args, fragment) {
  try {
    calculateQuote({ asOf: ASOF, ...args });
  } catch (err) {
    expect(err.status).toBe(422);
    expect(err.reason).toBe('NOT_ELIGIBLE');
    expect(err.details.join(' | ')).toContain(fragment);
    return;
  }
  throw new Error('expected NOT_ELIGIBLE');
}

/** The breakdown lines before "Base premium" must add up to the base premium. */
function expectBreakdownAddsUp(premium) {
  const idx = premium.breakdown.findIndex((l) => l.label === 'Base premium');
  const sum = premium.breakdown.slice(0, idx).reduce((s, l) => s + l.amount, 0);
  expect(Math.round(sum * 100) / 100).toBe(premium.basePremium);
}

describe('Health (BUSINESS_RULES §2)', () => {
  const p = product('HEALTH');
  const workedExample = {
    planType: 'FAMILY_FLOATER',
    members: [
      { relationship: 'SELF', age: 34, preExistingConditions: ['HYPERTENSION'] },
      { relationship: 'SPOUSE', age: 31 },
      { relationship: 'SON', age: 6 },
    ],
    sumInsured: 1_000_000,
    cityTier: 1,
  };

  it('matches the worked example', () => {
    const q = calculateQuote({ product: p, input: workedExample, riders: ['OPD_COVER'], asOf: ASOF });
    expect(q.premium.basePremium).toBe(19726.16);
    expect(q.premium.riderPremium).toBe(4500);
    expect(q.premium.netPremium).toBe(24226.16);
    expect(q.premium.tax).toBe(0);
    expect(q.premium.totalAnnualPremium).toBe(24226.16);
    expect(q.premium.loadings).toBe(877.25);
    expect(q.premium.discounts).toBe(3481.09);
    expect(q.sumInsured).toBe(1_000_000);
    expectBreakdownAddsUp(q.premium);
  });

  it('caps pre-existing condition loading at 30%', () => {
    const input = {
      planType: 'INDIVIDUAL',
      members: [{ relationship: 'SELF', age: 40, preExistingConditions: ['DIABETES', 'HYPERTENSION', 'ASTHMA', 'THYROID'] }],
      sumInsured: 500_000,
      cityTier: 2,
    };
    // 7,500 × 1.00 × 1.00 × 1.30
    expect(calculateQuote({ product: p, input, asOf: ASOF }).premium.basePremium).toBe(9750);
  });

  it('applies the 20% floater discount for 4+ members', () => {
    const input = {
      planType: 'FAMILY_FLOATER',
      members: [
        { relationship: 'SELF', age: 30 },
        { relationship: 'SPOUSE', age: 30 },
        { relationship: 'SON', age: 5 },
        { relationship: 'DAUGHTER', age: 3 },
      ],
      sumInsured: 500_000,
      cityTier: 2,
    };
    // (5,500 + 5,500 + 3,000 + 3,000) × 0.80
    expect(calculateQuote({ product: p, input, asOf: ASOF }).premium.basePremium).toBe(13600);
  });

  it('rejects invalid floater compositions and ages', () => {
    expectIneligible(
      { product: p, input: { ...workedExample, members: [{ relationship: 'SPOUSE', age: 30 }, { relationship: 'SON', age: 2 }] } },
      'must include yourself',
    );
    expectIneligible(
      { product: p, input: { ...workedExample, members: [{ relationship: 'SELF', age: 70 }, { relationship: 'SON', age: 2 }] } },
      'entry age must be 18–65',
    );
    expectIneligible(
      { product: p, input: { ...workedExample, members: [{ relationship: 'SELF', age: 40 }, { relationship: 'FATHER', age: 65 }] } },
      'only self, spouse and children',
    );
    expectIneligible({ product: p, input: { ...workedExample, planType: 'INDIVIDUAL' } }, 'exactly one person');
    expectIneligible({ product: p, input: { ...workedExample, sumInsured: 700_000 } }, 'Sum insured must be one of');
  });

  it('allows maternity only on a floater with a spouse', () => {
    const q = calculateQuote({ product: p, input: workedExample, riders: ['MATERNITY'], asOf: ASOF });
    expect(q.premium.riders).toEqual([{ code: 'MATERNITY', name: 'Maternity cover', premium: 6000 }]);
    expectIneligible(
      {
        product: p,
        input: { planType: 'INDIVIDUAL', members: [{ relationship: 'SELF', age: 30 }], sumInsured: 500_000, cityTier: 1 },
        riders: ['MATERNITY'],
      },
      'Maternity cover is only available with family floater plans',
    );
  });

  it('only allows annual payment', () => {
    expectIneligible({ product: p, input: workedExample, paymentFrequency: 'MONTHLY' }, 'Payment frequency');
  });
});

describe('Personal Accident (BUSINESS_RULES §3)', () => {
  const p = product('PERSONAL_ACCIDENT');
  const input = { age: 30, occupationClass: 2, annualIncome: 600_000, sumInsured: 2_500_000 };

  it('matches the worked example', () => {
    const q = calculateQuote({
      product: p,
      input,
      riders: ['HOSPITAL_CASH', 'TEMPORARY_DISABILITY'],
      asOf: ASOF,
    });
    expect(q.premium.basePremium).toBe(2250);
    expect(q.premium.riderPremium).toBe(1762.5);
    expect(q.premium.netPremium).toBe(4012.5);
    expect(q.premium.tax).toBe(722.25);
    expect(q.premium.totalAnnualPremium).toBe(4734.75);
    expectBreakdownAddsUp(q.premium);
  });

  it('applies age loading for 56–65', () => {
    // 2,500 × 0.60 = 1,500 × 1.25
    const q = calculateQuote({ product: p, input: { ...input, age: 60, occupationClass: 1 }, asOf: ASOF });
    expect(q.premium.basePremium).toBe(1875);
    expect(q.premium.loadings).toBe(375);
  });

  it('rejects class 4, age over 70 and sum insured above 12× income', () => {
    expectIneligible({ product: p, input: { ...input, occupationClass: 4 } }, 'Occupation class 4 is not eligible');
    expectIneligible({ product: p, input: { ...input, age: 71 } }, 'Age must be 18–70');
    expectIneligible({ product: p, input: { ...input, annualIncome: 200_000 } }, 'at most 12× annual income');
  });
});

describe('Term Life (BUSINESS_RULES §4)', () => {
  const p = product('TERM_LIFE');
  const input = {
    age: 30,
    gender: 'MALE',
    smoker: false,
    annualIncome: 1_200_000,
    sumAssured: 10_000_000,
    policyTermYears: 30,
  };

  it('matches the worked example (monthly)', () => {
    const q = calculateQuote({
      product: p,
      input,
      riders: ['ACCIDENTAL_DEATH_BENEFIT', 'WAIVER_OF_PREMIUM'],
      paymentFrequency: 'MONTHLY',
      asOf: ASOF,
    });
    expect(q.premium.basePremium).toBe(9975);
    expect(q.premium.riders.map((r) => r.premium)).toEqual([1000, 498.75]);
    expect(q.premium.netPremium).toBe(11473.75);
    expect(q.premium.totalAnnualPremium).toBe(11473.75);
    expect(q.premium.instalmentAmount).toBe(1003.95);
    expect(q.premium.instalmentsPerYear).toBe(12);
    expect(q.policyTermYears).toBe(30);
    expectBreakdownAddsUp(q.premium);
  });

  it('applies smoker loading and female discount', () => {
    // 10,000 × 0.95 = 9,500 × 1.6 = 15,200 × 0.9 = 13,680 × 1.0 (20 yrs)
    const q = calculateQuote({
      product: p,
      input: { ...input, smoker: true, gender: 'FEMALE', policyTermYears: 20 },
      asOf: ASOF,
    });
    expect(q.premium.basePremium).toBe(13680);
    expect(q.premium.loadings).toBe(5700);
    expect(q.premium.discounts).toBe(1520);
  });

  it('caps critical illness rider at ₹25L sum assured', () => {
    const q = calculateQuote({ product: p, input, riders: ['CRITICAL_ILLNESS'], asOf: ASOF });
    expect(q.premium.riders[0].premium).toBe(2500);
  });

  it('enforces maturity age, income and income multiple', () => {
    expectIneligible({ product: p, input: { ...input, age: 50, policyTermYears: 30 } }, 'cannot exceed 75');
    expectIneligible({ product: p, input: { ...input, annualIncome: 250_000 } }, 'Minimum annual income');
    expectIneligible({ product: p, input: { ...input, annualIncome: 300_000 } }, 'at most 25× annual income');
    expectIneligible({ product: p, input: { ...input, policyTermYears: 12 } }, 'Policy term must be one of');
  });
});

describe('Motor (BUSINESS_RULES §5)', () => {
  const p = product('MOTOR');
  // 2.4 years before ASOF
  const registrationDate = new Date(ASOF.getTime() - 2.4 * 365.25 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const car = {
    vehicleType: 'CAR',
    make: 'Maruti',
    model: 'Baleno',
    fuelType: 'PETROL',
    engineCC: 1197,
    exShowroomPrice: 700_000,
    registrationDate,
    registrationCityTier: 1,
    coverType: 'COMPREHENSIVE',
    claimFreeYears: 2,
    claimInLastPolicyYear: false,
  };

  it('matches the worked example', () => {
    const q = calculateQuote({ product: p, input: car, riders: ['ZERO_DEP', 'ROADSIDE_ASSIST'], asOf: ASOF });
    expect(q.sumInsured).toBe(490_000);
    expect(q.premium.details.thirdPartyPremium).toBe(3416);
    expect(q.premium.details.ownDamagePremium).toBe(16891.04);
    expect(q.premium.discounts).toBe(4222.76);
    expect(q.premium.basePremium).toBe(16084.28);
    expect(q.premium.riders.map((r) => r.premium)).toEqual([2533.66, 499]);
    expect(q.premium.netPremium).toBe(19116.94);
    expect(q.premium.tax).toBe(3441.05);
    expect(q.premium.totalAnnualPremium).toBe(22557.99);
    expectBreakdownAddsUp(q.premium);
  });

  it('third-party only: no IDV, no own damage', () => {
    const q = calculateQuote({ product: p, input: { ...car, coverType: 'THIRD_PARTY' }, asOf: ASOF });
    expect(q.sumInsured).toBe(0);
    expect(q.premium.basePremium).toBe(3416);
    expect(q.premium.totalAnnualPremium).toBe(4030.88);
  });

  it('resets NCB after a claim', () => {
    const q = calculateQuote({ product: p, input: { ...car, claimInLastPolicyYear: true }, asOf: ASOF });
    expect(q.premium.details.ncbPercent).toBe(0);
    expect(q.premium.discounts).toBe(0);
  });

  it('EV two-wheeler uses the equivalent slab with 15% TP discount', () => {
    const q = calculateQuote({
      product: p,
      input: { ...car, vehicleType: 'TWO_WHEELER', fuelType: 'EV', engineCC: undefined, coverType: 'THIRD_PARTY' },
      asOf: ASOF,
    });
    expect(q.premium.basePremium).toBe(606.9); // 714 × 0.85
  });

  it('IDV depreciation bands and the >5 years formula', () => {
    const rates = p.rates;
    expect(calculateIdv({ exShowroomPrice: 1_000_000 }, rates, 0.4)).toBe(950_000);
    expect(calculateIdv({ exShowroomPrice: 1_000_000 }, rates, 4.9)).toBe(500_000);
    expect(calculateIdv({ exShowroomPrice: 1_000_000 }, rates, 7.5)).toBe(400_000);
    expect(calculateIdv({ exShowroomPrice: 1_000_000 }, rates, 14)).toBe(100_000);
  });

  it('applies vehicle age loading and blocks zero-dep after 5 years', () => {
    const old = { ...car, registrationDate: '2018-06-01' };
    const q = calculateQuote({ product: p, input: old, asOf: ASOF });
    expect(q.premium.loadings).toBeGreaterThan(0);
    expectIneligible({ product: p, input: old, riders: ['ZERO_DEP'] }, 'up to 5 years old');
    expectIneligible({ product: p, input: { ...car, coverType: 'THIRD_PARTY' }, riders: ['ROADSIDE_ASSIST'] }, 'comprehensive cover');
    expectIneligible({ product: p, input: { ...car, vehicleType: 'TWO_WHEELER', engineCC: 150 }, riders: ['ENGINE_PROTECT'] }, 'cars');
  });

  it('rejects vehicles older than 15 years and future registration', () => {
    expectIneligible({ product: p, input: { ...car, registrationDate: '2010-01-01' } }, 'older than 15 years');
    expectIneligible({ product: p, input: { ...car, registrationDate: '2027-01-01' } }, 'cannot be in the future');
  });

  it('requires engine capacity for fuel vehicles', () => {
    expect(() => calculateQuote({ product: p, input: { ...car, engineCC: undefined }, asOf: ASOF })).toThrow(
      'Quote input is invalid',
    );
  });
});

describe('common rules', () => {
  it('rejects unknown riders', () => {
    expectIneligible(
      { product: product('PERSONAL_ACCIDENT'), input: { age: 30, occupationClass: 1, annualIncome: 1e6, sumInsured: 5e5 }, riders: ['NOPE'] },
      'Unknown rider NOPE',
    );
  });

  it('reports input errors with body.input paths', () => {
    try {
      calculateQuote({ product: product('TERM_LIFE'), input: { age: 'x' }, asOf: ASOF });
    } catch (err) {
      expect(err.status).toBe(400);
      expect(err.details.map((d) => d.path)).toContain('body.input.age');
      return;
    }
    throw new Error('expected validation error');
  });
});
