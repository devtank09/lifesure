// Premium engine: one calculator per insurance type, one shared pipeline (docs/BUSINESS_RULES.md §1).
//   validate input (400) -> eligibility (422) -> base premium -> riders -> net -> tax -> total -> instalment
import { BusinessRuleError, ValidationError } from '@lifesure/common';
import { FREQUENCIES, pct, priceRider, r2, riderConstraintViolation } from './common.js';
import * as health from './health.calculator.js';
import * as personalAccident from './personal-accident.calculator.js';
import * as termLife from './term-life.calculator.js';
import * as motor from './motor.calculator.js';

export const CALCULATORS = {
  HEALTH: health,
  PERSONAL_ACCIDENT: personalAccident,
  TERM_LIFE: termLife,
  MOTOR: motor,
};

/**
 * @param {object} args
 * @param {object} args.product   product document (plain object)
 * @param {object} args.input     type-specific input
 * @param {string[]} args.riders  selected rider codes
 * @param {string} args.paymentFrequency
 * @param {Date} [args.asOf]      calculation date (tests pass a fixed date)
 * @returns {{ input, selectedRiders, paymentFrequency, sumInsured, policyTermYears, premium }}
 */
export function calculateQuote({ product, input, riders = [], paymentFrequency = 'ANNUAL', asOf = new Date() }) {
  const calculator = CALCULATORS[product.type];
  if (!calculator) throw new Error(`No calculator for product type ${product.type}`);

  // 1. Shape of the input (400)
  const parsed = calculator.inputSchema.safeParse(input ?? {});
  if (!parsed.success) {
    throw new ValidationError(
      'Quote input is invalid',
      parsed.error.issues.map((i) => ({ path: ['body', 'input', ...i.path].join('.'), message: i.message })),
    );
  }
  const data = parsed.data;

  // 2. Eligibility and product options (422 with every reason at once)
  const reasons = calculator.eligibilityReasons(data, product, asOf);
  if (!product.options.paymentFrequencies.includes(paymentFrequency)) {
    reasons.push(
      `Payment frequency must be one of ${product.options.paymentFrequencies.join(', ').toLowerCase().replaceAll('_', '-')}`,
    );
  }
  const selected = [...new Set(riders)];
  for (const code of selected) {
    if (!product.riders.some((r) => r.code === code)) reasons.push(`Unknown rider ${code}`);
  }
  if (reasons.length) throw new BusinessRuleError('NOT_ELIGIBLE', 'Not eligible for this product', reasons);

  // 3. Base premium (type-specific)
  const base = calculator.calculateBase(data, product, asOf);

  // 4. Riders / add-ons
  const riderLines = [];
  for (const code of selected) {
    const rider = product.riders.find((r) => r.code === code);
    const violation = riderConstraintViolation(rider, data, base.riderContext);
    if (violation) reasons.push(violation);
    else riderLines.push({ code, name: rider.name, premium: priceRider(rider, base.riderContext) });
  }
  if (reasons.length) throw new BusinessRuleError('NOT_ELIGIBLE', 'Not eligible for this product', reasons);

  // 5. Totals
  const riderPremium = r2(riderLines.reduce((sum, l) => sum + l.premium, 0));
  const netPremium = r2(base.basePremium + riderPremium);
  const tax = r2(netPremium * product.taxRate);
  const totalAnnualPremium = r2(netPremium + tax);
  const frequency = FREQUENCIES[paymentFrequency];
  const instalmentAmount = r2(totalAnnualPremium * frequency.factor);

  const breakdown = [
    ...base.breakdown,
    { label: 'Base premium', amount: base.basePremium, kind: 'subtotal' },
    ...riderLines.map((l) => ({ label: l.name, amount: l.premium, kind: 'rider' })),
    { label: 'Net premium', amount: netPremium, kind: 'subtotal' },
    { label: `Tax (${pct(product.taxRate)})`, amount: tax, kind: 'line' },
    { label: 'Total annual premium', amount: totalAnnualPremium, kind: 'total' },
  ];
  if (paymentFrequency !== 'ANNUAL') {
    breakdown.push({
      label: `${paymentFrequency.replace('_', '-').toLowerCase()} instalment (${frequency.perYear}/year)`,
      amount: instalmentAmount,
      kind: 'total',
    });
  }

  return {
    input: data,
    selectedRiders: riderLines.map((l) => l.code),
    paymentFrequency,
    sumInsured: base.sumInsured,
    policyTermYears: base.policyTermYears,
    premium: {
      basePremium: base.basePremium,
      loadings: base.loadings,
      discounts: base.discounts,
      riders: riderLines,
      riderPremium,
      netPremium,
      taxRate: product.taxRate,
      tax,
      totalAnnualPremium,
      paymentFrequency,
      instalmentsPerYear: frequency.perYear,
      instalmentAmount,
      breakdown,
      details: base.derived,
    },
  };
}
