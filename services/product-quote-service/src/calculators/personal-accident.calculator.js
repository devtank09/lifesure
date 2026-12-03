// Personal Accident (docs/BUSINESS_RULES.md §3)
import { z } from 'zod';
import { createTracker, findBand, fmt, r2 } from './common.js';

export const inputSchema = z.object({
  age: z.number().int().min(0).max(120),
  occupationClass: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  annualIncome: z.number().positive(),
  sumInsured: z.number().positive(),
});

export function eligibilityReasons(input, product) {
  const e = product.eligibility;
  const reasons = [];
  if (input.age < e.minAge || input.age > e.maxAge) reasons.push(`Age must be ${e.minAge}–${e.maxAge}`);
  if (!e.eligibleOccupationClasses.includes(input.occupationClass)) {
    reasons.push(`Occupation class ${input.occupationClass} is not eligible for personal accident cover`);
  }
  const maxSi = input.annualIncome * product.rates.maxIncomeMultiple;
  if (input.sumInsured > maxSi) {
    reasons.push(`Sum insured can be at most ${product.rates.maxIncomeMultiple}× annual income (${fmt(maxSi)})`);
  }
  if (!product.options.sumInsured.includes(input.sumInsured)) {
    reasons.push(`Sum insured must be one of ${product.options.sumInsured.map(fmt).join(', ')}`);
  }
  return reasons;
}

export function calculateBase(input, product) {
  const rates = product.rates;
  const t = createTracker();
  const rate = rates.ratePer1000ByClass[String(input.occupationClass)];

  let basePremium = r2((input.sumInsured / 1000) * rate);
  t.line(`Occupation class ${input.occupationClass}: ${rate} per ₹1,000 of ${fmt(input.sumInsured)}`, basePremium);

  const ageLoading = findBand(rates.ageLoadings, input.age);
  if (ageLoading) basePremium = t.apply(basePremium, ageLoading.factor, `Age loading (age ${input.age})`);

  return {
    basePremium,
    sumInsured: input.sumInsured,
    policyTermYears: 1,
    loadings: t.loadings,
    discounts: t.discounts,
    breakdown: t.breakdown,
    riderContext: { basePremium, sumInsured: input.sumInsured },
    derived: { ratePer1000: rate },
  };
}
