// Shared premium helpers (docs/BUSINESS_RULES.md §1)

/** Round to 2 decimals after every step. */
export const r2 = (x) => Math.round(x * 100) / 100;

export const FREQUENCIES = {
  ANNUAL: { factor: 1, perYear: 1 },
  HALF_YEARLY: { factor: 0.51, perYear: 2 },
  QUARTERLY: { factor: 0.26, perYear: 4 },
  MONTHLY: { factor: 0.0875, perYear: 12 },
};

/** Finds the entry of `bands` ([{minAge, maxAge, ...}]) that contains `age`. */
export const findBand = (bands, age) => bands.find((b) => age >= b.minAge && age <= b.maxAge);

/** Whole years between two dates (fractional), e.g. vehicle age. */
export const yearsBetween = (from, to) => (to.getTime() - from.getTime()) / (365.25 * 24 * 60 * 60 * 1000);

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const fmt = (n) => `₹${inr.format(n)}`;
export const pct = (fraction) => `${r2(fraction * 100)}%`;

/**
 * Tracks loadings (premium increases) and discounts while multiplying factors,
 * and records a breakdown line for every change.
 */
export function createTracker() {
  const t = { loadings: 0, discounts: 0, breakdown: [] };

  t.line = (label, amount, kind = 'line') => t.breakdown.push({ label, amount: r2(amount), kind });

  /** amount × factor, recorded as a loading (factor > 1) or discount (factor < 1). */
  t.apply = (amount, factor, label) => {
    const next = r2(amount * factor);
    const delta = r2(next - amount);
    if (delta > 0) t.loadings = r2(t.loadings + delta);
    if (delta < 0) t.discounts = r2(t.discounts - delta);
    if (delta !== 0) t.line(label, delta);
    return next;
  };
  return t;
}

/** Prices one rider for the given context (docs/DATA_MODEL.md §2 rider pricing methods). */
export function priceRider(rider, ctx) {
  const { method, value, cap } = rider.pricing;
  switch (method) {
    case 'FLAT':
      return r2(value);
    case 'PER_MEMBER':
      return r2(value * ctx.memberCount);
    case 'PERCENT_OF_BASE':
      return r2(ctx.basePremium * value);
    case 'PERCENT_OF_OD':
      return r2(ctx.odBeforeNcb * value);
    case 'PER_1000_SI':
      return r2((Math.min(ctx.sumInsured, cap ?? Infinity) / 1000) * value);
    case 'FLAT_BY_VEHICLE':
      return r2(value[ctx.vehicleType]);
    default:
      throw new Error(`Unknown rider pricing method ${method}`);
  }
}

/** Returns a reason string if the rider is not allowed for this input, otherwise null. */
export function riderConstraintViolation(rider, input, ctx) {
  const c = rider.constraints || {};
  if (c.planTypes && !c.planTypes.includes(input.planType)) {
    return `${rider.name} is only available with ${c.planTypes.join('/').toLowerCase().replaceAll('_', ' ')} plans`;
  }
  if (c.requiresRelationship && !input.members?.some((m) => m.relationship === c.requiresRelationship)) {
    return `${rider.name} requires a ${c.requiresRelationship.toLowerCase()} to be covered`;
  }
  if (c.coverTypes && !c.coverTypes.includes(input.coverType)) {
    return `${rider.name} is only available with ${c.coverTypes.join('/').toLowerCase().replaceAll('_', ' ')} cover`;
  }
  if (c.vehicleTypes && !c.vehicleTypes.includes(input.vehicleType)) {
    return `${rider.name} is only available for ${c.vehicleTypes.join('/').toLowerCase().replaceAll('_', ' ')}s`;
  }
  if (c.maxVehicleAgeYears !== undefined && ctx.vehicleAgeYears > c.maxVehicleAgeYears) {
    return `${rider.name} is only available for vehicles up to ${c.maxVehicleAgeYears} years old`;
  }
  return null;
}
