// Motor (docs/BUSINESS_RULES.md §5)
import { z } from 'zod';
import { createTracker, fmt, pct, r2, yearsBetween } from './common.js';

export const inputSchema = z
  .object({
    vehicleType: z.enum(['CAR', 'TWO_WHEELER']),
    make: z.string().trim().min(1).max(40),
    model: z.string().trim().min(1).max(40),
    fuelType: z.enum(['PETROL', 'DIESEL', 'CNG', 'EV']),
    engineCC: z.number().int().min(50).max(8000).optional(),
    exShowroomPrice: z.number().min(10_000).max(50_000_000),
    registrationDate: z.iso.date('Use the format YYYY-MM-DD'),
    registrationCityTier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    coverType: z.enum(['COMPREHENSIVE', 'THIRD_PARTY']),
    claimFreeYears: z.number().int().min(0).max(50),
    claimInLastPolicyYear: z.boolean(),
  })
  .refine((v) => v.fuelType === 'EV' || v.engineCC !== undefined, {
    message: 'Engine capacity is required for non-electric vehicles',
    path: ['engineCC'],
  });

export const vehicleAge = (input, asOf) => yearsBetween(new Date(`${input.registrationDate}T00:00:00Z`), asOf);

export function eligibilityReasons(input, product, asOf) {
  const reasons = [];
  const age = vehicleAge(input, asOf);
  if (age < 0) reasons.push('Registration date cannot be in the future');
  if (age > product.eligibility.maxVehicleAgeYears) {
    reasons.push(`Vehicles older than ${product.eligibility.maxVehicleAgeYears} years cannot be insured`);
  }
  return reasons;
}

/** Engine capacity used for slab lookups. EVs use a fixed equivalent (BUSINESS_RULES.md §5). */
const effectiveCC = (input, rates) =>
  input.fuelType === 'EV' ? rates.evEquivalentCC[input.vehicleType] : input.engineCC;

const slab = (slabs, cc) => slabs.find((s) => s.maxCC === null || cc <= s.maxCC);

export function calculateIdv(input, rates, age) {
  const band = rates.idvDepreciation.find((d) => age <= d.maxAgeYears);
  const keep = band
    ? 1 - band.rate
    : Math.max(rates.idvAfter5.floor, rates.idvAfter5.base - rates.idvAfter5.perYear * (Math.floor(age) - 5));
  return r2(input.exShowroomPrice * keep);
}

export function calculateBase(input, product, asOf) {
  const rates = product.rates;
  const t = createTracker();
  const age = vehicleAge(input, asOf);
  const cc = effectiveCC(input, rates);

  let tp = slab(rates.thirdParty[input.vehicleType], cc).amount;
  if (input.fuelType === 'EV') tp = r2(tp * rates.evThirdPartyFactor);
  t.line('Third-party liability', tp);

  let idv = 0;
  let odBeforeNcb = 0;
  let odAfterNcb = 0;
  let ncb = 0;
  if (input.coverType === 'COMPREHENSIVE') {
    idv = calculateIdv(input, rates, age);
    const odRate = slab(rates.odRates[input.vehicleType], cc).rate;
    let od = r2(idv * odRate);
    od = r2(od * rates.cityTierFactors[String(input.registrationCityTier)]);
    t.line(`Own damage: ${pct(odRate)} of IDV ${fmt(idv)} (city tier ${input.registrationCityTier})`, od);

    const loading = [...rates.vehicleAgeLoadings]
      .sort((a, b) => b.minAgeYears - a.minAgeYears)
      .find((l) => age > l.minAgeYears);
    if (loading) od = t.apply(od, loading.factor, `Vehicle age loading (over ${loading.minAgeYears} years)`);
    odBeforeNcb = od;

    ncb = input.claimInLastPolicyYear ? 0 : rates.ncbByClaimFreeYears[Math.min(input.claimFreeYears, 5)];
    odAfterNcb = ncb ? t.apply(od, 1 - ncb, `No claim bonus (${pct(ncb)})`) : od;
  }

  const basePremium = r2(tp + odAfterNcb);
  return {
    basePremium,
    sumInsured: idv,
    policyTermYears: 1,
    loadings: t.loadings,
    discounts: t.discounts,
    breakdown: t.breakdown,
    riderContext: { basePremium, odBeforeNcb, vehicleType: input.vehicleType, vehicleAgeYears: age },
    derived: {
      idv,
      vehicleAgeYears: r2(age),
      thirdPartyPremium: tp,
      ownDamagePremium: odBeforeNcb,
      ncbPercent: r2(ncb * 100),
    },
  };
}
