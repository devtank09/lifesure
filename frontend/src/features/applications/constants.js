// Declarations per insurance type (docs/BUSINESS_RULES.md §6)
export const DECLARATIONS = {
  PREVIOUSLY_DECLINED: 'Has any insurer ever declined, postponed or loaded a proposal for you?',
  HOSPITALIZED_LAST_2_YEARS: 'Has any insured member been hospitalised in the last 2 years?',
  MEDICAL_HISTORY: 'Have you ever been diagnosed with heart disease, cancer, stroke, kidney disease or diabetes?',
  TERMINAL_ILLNESS: 'Are you currently diagnosed with a terminal illness?',
  HAZARDOUS_HOBBY: 'Do you take part in hazardous hobbies (e.g. scuba diving, mountaineering, motor racing)?',
  HAZARDOUS_SPORTS_PROFESSIONAL: 'Do you take part in hazardous sports at a professional level?',
  EXISTING_DISABILITY: 'Do you have any existing physical disability?',
  COMMERCIAL_USE: 'Is the vehicle used for commercial purposes (taxi, delivery, rental)?',
  VEHICLE_MODIFIED: 'Has the vehicle been modified from the manufacturer’s specification?',
};

export const DECLARATIONS_BY_TYPE = {
  HEALTH: ['PREVIOUSLY_DECLINED', 'HOSPITALIZED_LAST_2_YEARS'],
  TERM_LIFE: ['PREVIOUSLY_DECLINED', 'MEDICAL_HISTORY', 'TERMINAL_ILLNESS', 'HAZARDOUS_HOBBY'],
  PERSONAL_ACCIDENT: ['PREVIOUSLY_DECLINED', 'HAZARDOUS_SPORTS_PROFESSIONAL', 'EXISTING_DISABILITY'],
  MOTOR: ['PREVIOUSLY_DECLINED', 'COMMERCIAL_USE', 'VEHICLE_MODIFIED'],
};

export const NOMINEES_REQUIRED = ['TERM_LIFE', 'PERSONAL_ACCIDENT'];

export const UNDERWRITING_REASON_LABELS = {
  TL_TERMINAL_ILLNESS: 'Terminal illness declared',
  PA_HAZARDOUS_SPORTS: 'Professional hazardous sports',
  MOT_COMMERCIAL_USE: 'Vehicle used commercially',
  ALL_PREVIOUSLY_DECLINED: 'Previously declined by an insurer',
  TL_HIGH_SUM_ASSURED: 'Sum assured above ₹2 crore',
  TL_AGE_SUM_ASSURED: 'Age over 50 with sum assured above ₹1 crore',
  TL_MEDICAL_HISTORY: 'Medical history declared',
  TL_HAZARDOUS_HOBBY: 'Hazardous hobby declared',
  HLT_HEART_DISEASE: 'Member with heart disease',
  HLT_SENIOR_PED: 'Member over 55 with a pre-existing condition',
  HLT_RECENT_HOSPITALIZATION: 'Recent hospitalisation',
  PA_HIGH_SUM_INSURED: 'Sum insured above ₹50 lakh',
  PA_EXISTING_DISABILITY: 'Existing disability declared',
  MOT_OLD_VEHICLE: 'Comprehensive cover for a vehicle over 10 years old',
  MOT_MANY_CLAIMS: 'More than 2 claims in the last 3 years',
  MOT_MODIFIED: 'Modified vehicle',
};

export const reasonLabel = (code) => UNDERWRITING_REASON_LABELS[code] || code;

export const ageOn = (dob) => {
  if (!dob) return null;
  const d = new Date(`${dob}T00:00:00`);
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
  return a;
};
