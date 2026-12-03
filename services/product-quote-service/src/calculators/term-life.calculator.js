// Term Life (docs/BUSINESS_RULES.md §4)
import { z } from 'zod';
import { createTracker, findBand, fmt, r2 } from './common.js';

export const inputSchema = z.object({
  age: z.number().int().min(0).max(120),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  smoker: z.boolean(),
  annualIncome: z.number().positive(),
  sumAssured: z.number().positive(),
  policyTermYears: z.number().int().positive(),
});

export function eligibilityReasons(input, product) {
  const e = product.eligibility;
  const rates = product.rates;
  const reasons = [];
  if (input.age < e.minAge || input.age > e.maxAge) reasons.push(`Entry age must be ${e.minAge}–${e.maxAge}`);
  if (input.age + input.policyTermYears > e.maxMaturityAge) {
    reasons.push(`Age at the end of the policy (${input.age + input.policyTermYears}) cannot exceed ${e.maxMaturityAge}`);
  }
  if (input.annualIncome < rates.minAnnualIncome) {
    reasons.push(`Minimum annual income is ${fmt(rates.minAnnualIncome)}`);
  }
  const multiple = findBand(rates.incomeMultiples, input.age);
  if (multiple && input.sumAssured > input.annualIncome * multiple.multiple) {
    reasons.push(
      `At age ${input.age} the sum assured can be at most ${multiple.multiple}× annual income (${fmt(input.annualIncome * multiple.multiple)})`,
    );
  }
  if (!product.options.sumInsured.includes(input.sumAssured)) {
    reasons.push(`Sum assured must be one of ${product.options.sumInsured.map(fmt).join(', ')}`);
  }
  if (!product.options.policyTermYears.includes(input.policyTermYears)) {
    reasons.push(`Policy term must be one of ${product.options.policyTermYears.join(', ')} years`);
  }
  return reasons;
}

export function calculateBase(input, product) {
  const rates = product.rates;
  const t = createTracker();
  const band = findBand(rates.ratePer1000ByAgeBand, input.age);

  let basePremium = r2((input.sumAssured / 1000) * band.rate);
  t.line(`Age ${input.age}: ${band.rate} per ₹1,000 of ${fmt(input.sumAssured)}`, basePremium);

  if (input.smoker) basePremium = t.apply(basePremium, rates.smokerFactor, 'Smoker loading');
  if (input.gender === 'FEMALE') basePremium = t.apply(basePremium, rates.femaleFactor, 'Female discount');
  const term = [...rates.termFactors]
    .sort((a, b) => a.maxTerm - b.maxTerm)
    .find((f) => input.policyTermYears <= f.maxTerm);
  basePremium = t.apply(basePremium, term.factor, `Policy term ${input.policyTermYears} years`);

  return {
    basePremium,
    sumInsured: input.sumAssured,
    policyTermYears: input.policyTermYears,
    loadings: t.loadings,
    discounts: t.discounts,
    breakdown: t.breakdown,
    riderContext: { basePremium, sumInsured: input.sumAssured },
    derived: { ratePer1000: band.rate },
  };
}
