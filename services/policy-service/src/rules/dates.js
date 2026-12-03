// Date helpers for business dates (UTC, date-only). docs/BUSINESS_RULES.md §7

const DAY = 24 * 60 * 60 * 1000;

/** Today (or the given instant) truncated to a UTC date. */
export const toDateOnly = (d = new Date()) => {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};
export const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY);
export const daysBetween = (from, to) => Math.round((toDateOnly(to) - toDateOnly(from)) / DAY);

export function addMonths(d, months) {
  const x = new Date(d);
  const day = x.getUTCDate();
  const r = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, lastDay));
  return r;
}
export const addYears = (d, years) => addMonths(d, years * 12);

export const FREQUENCY_MONTHS = { ANNUAL: 12, HALF_YEARLY: 6, QUARTERLY: 3, MONTHLY: 1 };

/** Grace period: monthly 15 days, others 30 days. */
export const graceDays = (frequency) => (frequency === 'MONTHLY' ? 15 : 30);

/** end_date = start + term years − 1 day */
export const endDateFor = (start, years) => addDays(addYears(toDateOnly(start), years), -1);

/** Next instalment date after `from`, or null when it would pass the end date. */
export function nextDueAfter(from, frequency, endDate) {
  const next = addMonths(toDateOnly(from), FREQUENCY_MONTHS[frequency]);
  return next > toDateOnly(endDate) ? null : next;
}

/** Whole years between a YYYY-MM-DD (or Date) and `on`. */
export function ageOn(dob, on = new Date()) {
  const b = new Date(typeof dob === 'string' && dob.length === 10 ? `${dob}T00:00:00Z` : dob);
  const t = new Date(on);
  let age = t.getUTCFullYear() - b.getUTCFullYear();
  const m = t.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && t.getUTCDate() < b.getUTCDate())) age--;
  return age;
}
