import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import HealingIcon from '@mui/icons-material/Healing';
import FavoriteIcon from '@mui/icons-material/Favorite';
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar';
import { formatINR } from './format.js';

export const INSURANCE_TYPES = {
  HEALTH: { label: 'Health', Icon: LocalHospitalIcon, blurb: 'Hospital cover for you and your family' },
  PERSONAL_ACCIDENT: { label: 'Personal Accident', Icon: HealingIcon, blurb: 'Protection against accidental death and disability' },
  TERM_LIFE: { label: 'Term Life', Icon: FavoriteIcon, blurb: 'High life cover at a low premium' },
  MOTOR: { label: 'Motor', Icon: DirectionsCarIcon, blurb: 'Car and two-wheeler insurance' },
};

export const FREQUENCY_LABELS = {
  ANNUAL: 'Yearly',
  HALF_YEARLY: 'Half-yearly',
  QUARTERLY: 'Quarterly',
  MONTHLY: 'Monthly',
};
export const PER_FREQUENCY = { ANNUAL: '/ year', HALF_YEARLY: '/ half-year', QUARTERLY: '/ quarter', MONTHLY: '/ month' };

export const RELATIONSHIP_LABELS = {
  SELF: 'Self',
  SPOUSE: 'Spouse',
  SON: 'Son',
  DAUGHTER: 'Daughter',
  FATHER: 'Father',
  MOTHER: 'Mother',
};

export const PED_LABELS = {
  DIABETES: 'Diabetes',
  HYPERTENSION: 'Hypertension',
  ASTHMA: 'Asthma',
  THYROID: 'Thyroid',
  HEART_DISEASE: 'Heart disease',
};

export const OCCUPATION_CLASSES = {
  1: 'Class 1: office / desk work',
  2: 'Class 2: field work, light manual',
  3: 'Class 3: heavy manual, drivers, construction',
  4: 'Class 4: mining, explosives, professional sports',
};

/** ₹10 lakh / ₹1.5 crore */
export function formatAmountShort(n) {
  if (n >= 10_000_000) return `₹${+(n / 10_000_000).toFixed(2)} crore`;
  if (n >= 100_000) return `₹${+(n / 100_000).toFixed(2)} lakh`;
  return formatINR(n);
}

/** Whole years between a YYYY-MM-DD date and today. */
export function ageFromDob(dob) {
  if (!dob) return '';
  const d = new Date(`${dob}T00:00:00`);
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age--;
  return age;
}

const yesNo = (b) => (b ? 'Yes' : 'No');
const titleCase = (s) => String(s).replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/** Human-readable [label, value] rows describing a quote's input. */
export function describeInput(type, input) {
  switch (type) {
    case 'HEALTH':
      return [
        ['Plan', titleCase(input.planType)],
        ['City tier', input.cityTier],
        ...input.members.map((m, i) => [
          `Member ${i + 1}`,
          `${RELATIONSHIP_LABELS[m.relationship]}, age ${m.age}${
            m.preExistingConditions?.length ? ` (${m.preExistingConditions.map((c) => PED_LABELS[c]).join(', ')})` : ''
          }`,
        ]),
      ];
    case 'PERSONAL_ACCIDENT':
      return [
        ['Age', input.age],
        ['Occupation', OCCUPATION_CLASSES[input.occupationClass]],
        ['Annual income', formatINR(input.annualIncome)],
      ];
    case 'TERM_LIFE':
      return [
        ['Age', input.age],
        ['Gender', titleCase(input.gender)],
        ['Smoker', yesNo(input.smoker)],
        ['Annual income', formatINR(input.annualIncome)],
      ];
    case 'MOTOR':
      return [
        ['Vehicle', `${input.make} ${input.model} (${titleCase(input.vehicleType)})`],
        ['Fuel', titleCase(input.fuelType)],
        ...(input.engineCC ? [['Engine', `${input.engineCC} cc`]] : []),
        ['Ex-showroom price', formatINR(input.exShowroomPrice)],
        ['Registered on', input.registrationDate],
        ['Cover', titleCase(input.coverType)],
        ['Claim-free years', input.claimInLastPolicyYear ? '0 (claim last year)' : input.claimFreeYears],
      ];
    default:
      return Object.entries(input).map(([k, v]) => [k, String(v)]);
  }
}
