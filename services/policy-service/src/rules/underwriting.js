// Submission pre-checks + underwriting rules (docs/BUSINESS_RULES.md §6). Pure functions.
import { ageOn } from './dates.js';

const CR = 10_000_000;
const L = 100_000;

const PROPOSER_FIELDS = ['fullName', 'dateOfBirth', 'gender', 'email', 'phone', 'addressLine1', 'city', 'state', 'pincode'];
const missing = (obj, fields) => fields.filter((f) => obj?.[f] === undefined || obj?.[f] === null || obj?.[f] === '');

/** Nominees rules: required for TERM_LIFE / PERSONAL_ACCIDENT, shares = 100, minors need an appointee. */
export function nomineeProblems(insuranceType, nominees = [], now = new Date()) {
  const problems = [];
  const required = insuranceType === 'TERM_LIFE' || insuranceType === 'PERSONAL_ACCIDENT';
  if (required && nominees.length === 0) problems.push('At least one nominee is required');
  if (nominees.length) {
    const total = nominees.reduce((s, n) => s + Number(n.sharePercent), 0);
    if (Math.abs(total - 100) > 0.001) problems.push(`Nominee shares must add up to 100% (now ${total}%)`);
    for (const n of nominees) {
      if (ageOn(n.dateOfBirth, now) < 18 && !n.appointeeName) {
        problems.push(`${n.fullName} is a minor: an appointee is required`);
      }
    }
  }
  return problems;
}

/** Missing sections/fields for the insurance type. */
export function completenessProblems(app) {
  const problems = [];
  const miss = missing(app.proposerDetails, PROPOSER_FIELDS);
  if (!app.proposerDetails) problems.push('Proposer details are missing');
  else if (miss.length) problems.push(`Proposer details missing: ${miss.join(', ')}`);

  const insured = app.insuredDetails;
  const quoteInput = app.quoteSnapshot?.input || {};
  if (!insured) problems.push('Insured details are missing');
  else if (app.insuranceType === 'HEALTH') {
    const members = insured.members || [];
    if (members.length !== (quoteInput.members || []).length) {
      problems.push('Details are required for every member in the quote');
    }
    members.forEach((m, i) => {
      const mm = missing(m, ['fullName', 'relationship', 'dateOfBirth', 'gender']);
      if (mm.length) problems.push(`Member ${i + 1} missing: ${mm.join(', ')}`);
    });
  } else if (app.insuranceType === 'MOTOR') {
    const mm = missing(insured, ['registrationNumber', 'chassisNumber', 'engineNumber']);
    if (mm.length) problems.push(`Vehicle details missing: ${mm.join(', ')}`);
  } else {
    const mm = missing(insured, ['fullName', 'dateOfBirth', 'gender']);
    if (mm.length) problems.push(`Life assured details missing: ${mm.join(', ')}`);
  }
  if (!app.declarations) problems.push('Declarations are missing');
  return problems;
}

/** Insured ages (from DOB) must match the quote (±1 year tolerance). */
export function quoteMismatchProblems(app, now = new Date()) {
  const input = app.quoteSnapshot?.input || {};
  const insured = app.insuredDetails || {};
  const problems = [];
  const differs = (dob, age) => dob && Math.abs(ageOn(dob, now) - age) > 1;

  if (app.insuranceType === 'HEALTH') {
    (input.members || []).forEach((qm, i) => {
      const m = insured.members?.[i];
      if (!m) return;
      if (m.relationship !== qm.relationship) problems.push(`Member ${i + 1} relationship differs from the quote`);
      if (differs(m.dateOfBirth, qm.age)) problems.push(`Member ${i + 1} age differs from the quote (${qm.age})`);
    });
  } else if (app.insuranceType === 'TERM_LIFE' || app.insuranceType === 'PERSONAL_ACCIDENT') {
    if (differs(insured.dateOfBirth, input.age)) problems.push(`Age differs from the quote (${input.age})`);
  }
  return problems;
}

/**
 * All submission pre-checks. Returns [{ code, message }]; empty = OK.
 * ctx: { kycStatus, now }
 */
export function preCheckProblems(app, { kycStatus, now = new Date() }) {
  const out = [];
  if (kycStatus !== 'VERIFIED') out.push({ code: 'KYC_NOT_VERIFIED', message: 'Your KYC must be verified before you submit' });
  if (new Date(app.expiresAt) < now) out.push({ code: 'QUOTE_EXPIRED', message: 'The quote has expired. Please get a new quote' });
  for (const m of completenessProblems(app)) out.push({ code: 'INCOMPLETE_APPLICATION', message: m });
  for (const m of nomineeProblems(app.insuranceType, app.nominees, now)) out.push({ code: 'NOMINEES_INVALID', message: m });
  for (const m of quoteMismatchProblems(app, now)) out.push({ code: 'QUOTE_MISMATCH', message: m });
  return out;
}

const vehicleAgeYears = (input, now) =>
  input.registrationDate ? (now - new Date(`${input.registrationDate}T00:00:00Z`)) / (365.25 * 24 * 3600 * 1000) : 0;

/** Underwriting rules → { decision: AUTO_APPROVED | REFERRED | DECLINED, reasons: [codes] } */
export function underwrite(app, now = new Date()) {
  const input = app.quoteSnapshot?.input || {};
  const d = app.declarations || {};
  const si = Number(app.sumInsured);
  const declines = [];
  const refers = [];

  if (d.PREVIOUSLY_DECLINED) refers.push('ALL_PREVIOUSLY_DECLINED');

  switch (app.insuranceType) {
    case 'TERM_LIFE':
      if (d.TERMINAL_ILLNESS) declines.push('TL_TERMINAL_ILLNESS');
      if (si > 2 * CR) refers.push('TL_HIGH_SUM_ASSURED');
      if (input.age > 50 && si > 1 * CR) refers.push('TL_AGE_SUM_ASSURED');
      if (d.MEDICAL_HISTORY) refers.push('TL_MEDICAL_HISTORY');
      if (d.HAZARDOUS_HOBBY) refers.push('TL_HAZARDOUS_HOBBY');
      break;
    case 'HEALTH': {
      const members = input.members || [];
      if (members.some((m) => (m.preExistingConditions || []).includes('HEART_DISEASE'))) refers.push('HLT_HEART_DISEASE');
      if (members.some((m) => m.age > 55 && (m.preExistingConditions || []).length)) refers.push('HLT_SENIOR_PED');
      if (d.HOSPITALIZED_LAST_2_YEARS) refers.push('HLT_RECENT_HOSPITALIZATION');
      break;
    }
    case 'PERSONAL_ACCIDENT':
      if (d.HAZARDOUS_SPORTS_PROFESSIONAL) declines.push('PA_HAZARDOUS_SPORTS');
      if (si > 50 * L) refers.push('PA_HIGH_SUM_INSURED');
      if (d.EXISTING_DISABILITY) refers.push('PA_EXISTING_DISABILITY');
      break;
    case 'MOTOR':
      if (d.COMMERCIAL_USE) declines.push('MOT_COMMERCIAL_USE');
      if (input.coverType === 'COMPREHENSIVE' && vehicleAgeYears(input, now) > 10) refers.push('MOT_OLD_VEHICLE');
      if (Number(d.CLAIMS_LAST_3_YEARS || 0) > 2) refers.push('MOT_MANY_CLAIMS');
      if (d.VEHICLE_MODIFIED) refers.push('MOT_MODIFIED');
      break;
    default:
      break;
  }

  if (declines.length) return { decision: 'DECLINED', reasons: [...declines, ...refers] };
  if (refers.length) return { decision: 'REFERRED', reasons: refers };
  return { decision: 'AUTO_APPROVED', reasons: [] };
}

export const STATUS_FOR_DECISION = { AUTO_APPROVED: 'PAYMENT_PENDING', REFERRED: 'UNDER_REVIEW', DECLINED: 'REJECTED' };
