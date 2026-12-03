// Health Insurance (docs/BUSINESS_RULES.md §2)
import { z } from 'zod';
import { createTracker, findBand, fmt, pct, r2 } from './common.js';

const ADULTS = ['SELF', 'SPOUSE', 'FATHER', 'MOTHER'];
const FLOATER_RELATIONSHIPS = ['SELF', 'SPOUSE', 'SON', 'DAUGHTER'];

export const inputSchema = z.object({
  planType: z.enum(['INDIVIDUAL', 'FAMILY_FLOATER']),
  members: z
    .array(
      z.object({
        relationship: z.enum(['SELF', 'SPOUSE', 'SON', 'DAUGHTER', 'FATHER', 'MOTHER']),
        age: z.number().int().min(0).max(120),
        preExistingConditions: z
          .array(z.enum(['DIABETES', 'HYPERTENSION', 'ASTHMA', 'THYROID', 'HEART_DISEASE']))
          .default([])
          .transform((list) => [...new Set(list)]),
      }),
    )
    .min(1, 'Add at least one member')
    .max(6, 'At most 6 members'),
  sumInsured: z.number().positive(),
  cityTier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

export function eligibilityReasons(input, product) {
  const e = product.eligibility;
  const reasons = [];
  const { members } = input;
  const count = (rel) => members.filter((m) => m.relationship === rel).length;

  if (input.planType === 'INDIVIDUAL' && members.length !== 1) {
    reasons.push('An individual plan covers exactly one person');
  }
  if (input.planType === 'FAMILY_FLOATER') {
    if (members.length < e.floaterMinMembers || members.length > e.floaterMaxMembers) {
      reasons.push(`A family floater covers ${e.floaterMinMembers} to ${e.floaterMaxMembers} members`);
    }
    if (members.some((m) => !FLOATER_RELATIONSHIPS.includes(m.relationship))) {
      reasons.push('A family floater can cover only self, spouse and children');
    }
    if (count('SELF') !== 1) reasons.push('A family floater must include yourself (SELF) exactly once');
    if (count('SPOUSE') > 1) reasons.push('Only one spouse can be covered');
    if (members.filter((m) => ADULTS.includes(m.relationship)).length > e.floaterMaxAdults) {
      reasons.push(`A family floater covers at most ${e.floaterMaxAdults} adults`);
    }
  }
  for (const m of members) {
    const adult = ADULTS.includes(m.relationship);
    const [min, max] = adult ? [e.adultMinAge, e.adultMaxAge] : [e.childMinAge, e.childMaxAge];
    if (m.age < min || m.age > max) {
      reasons.push(`${label(m)}: entry age must be ${min}–${max} (is ${m.age})`);
    }
  }
  if (!product.options.sumInsured.includes(input.sumInsured)) {
    reasons.push(`Sum insured must be one of ${product.options.sumInsured.map(fmt).join(', ')}`);
  }
  return reasons;
}

export function calculateBase(input, product) {
  const rates = product.rates;
  const t = createTracker();
  const siFactor = rates.sumInsuredFactors[String(input.sumInsured)];
  const cityFactor = rates.cityTierFactors[String(input.cityTier)];

  let sum = 0;
  for (const m of input.members) {
    const band = findBand(rates.baseByAgeBand, m.age);
    let premium = r2(band.amount * siFactor);
    premium = r2(premium * cityFactor);
    const ped = Math.min(m.preExistingConditions.length * rates.pedLoadingPerCondition, rates.pedLoadingMax);
    const before = premium;
    premium = r2(premium * (1 + ped));
    t.loadings = r2(t.loadings + (premium - before));
    t.line(`${label(m)}, age ${m.age}${ped ? ` (pre-existing conditions +${pct(ped)})` : ''}`, premium);
    sum = r2(sum + premium);
  }

  let basePremium = sum;
  if (input.planType === 'FAMILY_FLOATER') {
    const tier = [...rates.floaterDiscounts]
      .sort((a, b) => b.minMembers - a.minMembers)
      .find((d) => input.members.length >= d.minMembers);
    if (tier) basePremium = t.apply(sum, 1 - tier.discount, `Family floater discount (${pct(tier.discount)})`);
  }

  return {
    basePremium,
    sumInsured: input.sumInsured,
    policyTermYears: 1,
    loadings: t.loadings,
    discounts: t.discounts,
    breakdown: t.breakdown,
    riderContext: { basePremium, memberCount: input.members.length, sumInsured: input.sumInsured },
    derived: { siFactor, cityFactor },
  };
}

function label(m) {
  return m.relationship.charAt(0) + m.relationship.slice(1).toLowerCase();
}
