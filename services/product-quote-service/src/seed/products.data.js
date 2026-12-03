// Seed catalog: one product per insurance type. Rates = docs/BUSINESS_RULES.md seed values.
const L = 100_000; // 1 lakh
const CR = 10_000_000; // 1 crore

export const PRODUCTS = [
  {
    code: 'HEALTH_FAMILY_SHIELD',
    type: 'HEALTH',
    name: 'Family Health Shield',
    tagline: 'Cashless-style hospital cover for you and your family',
    description:
      'Covers hospitalisation, day-care procedures and pre/post hospitalisation expenses. Choose an individual plan or one family floater sum insured shared by your spouse and children.',
    features: [
      'Sum insured from ₹3 lakh to ₹1 crore',
      'Individual or family floater (self, spouse and up to 4 children)',
      'Day-care procedures covered',
      'Pre (30 days) and post (60 days) hospitalisation expenses',
      'Lifelong renewability',
    ],
    exclusions: [
      'Claims in the first 30 days, except accidents',
      'Pre-existing conditions during the first 2 years',
      'Cosmetic and dental treatment unless caused by an accident',
      'Self-inflicted injuries, substance abuse',
    ],
    eligibility: {
      adultMinAge: 18,
      adultMaxAge: 65,
      childMinAge: 0,
      childMaxAge: 25,
      floaterMinMembers: 2,
      floaterMaxMembers: 6,
      floaterMaxAdults: 2,
    },
    options: {
      sumInsured: [3 * L, 5 * L, 10 * L, 25 * L, 50 * L, 1 * CR],
      paymentFrequencies: ['ANNUAL'],
    },
    rates: {
      baseByAgeBand: [
        { minAge: 0, maxAge: 17, amount: 3000 },
        { minAge: 18, maxAge: 25, amount: 4500 },
        { minAge: 26, maxAge: 35, amount: 5500 },
        { minAge: 36, maxAge: 45, amount: 7500 },
        { minAge: 46, maxAge: 55, amount: 11000 },
        { minAge: 56, maxAge: 60, amount: 15500 },
        { minAge: 61, maxAge: 120, amount: 21000 },
      ],
      sumInsuredFactors: {
        [3 * L]: 0.75,
        [5 * L]: 1.0,
        [10 * L]: 1.45,
        [25 * L]: 2.0,
        [50 * L]: 2.5,
        [1 * CR]: 3.0,
      },
      cityTierFactors: { 1: 1.1, 2: 1.0, 3: 0.9 },
      pedLoadingPerCondition: 0.1,
      pedLoadingMax: 0.3,
      floaterDiscounts: [
        { minMembers: 2, discount: 0.1 },
        { minMembers: 3, discount: 0.15 },
        { minMembers: 4, discount: 0.2 },
      ],
    },
    taxRate: 0,
    riders: [
      {
        code: 'OPD_COVER',
        name: 'OPD cover',
        description: 'Doctor consultations, diagnostics and pharmacy bills without hospitalisation.',
        pricing: { method: 'PER_MEMBER', value: 1500 },
      },
      {
        code: 'MATERNITY',
        name: 'Maternity cover',
        description: 'Delivery expenses and new-born cover (family floater with spouse only).',
        pricing: { method: 'FLAT', value: 6000 },
        constraints: { planTypes: ['FAMILY_FLOATER'], requiresRelationship: 'SPOUSE' },
      },
      {
        code: 'CRITICAL_ILLNESS',
        name: 'Critical illness',
        description: 'Lump sum on diagnosis of a listed critical illness.',
        pricing: { method: 'PERCENT_OF_BASE', value: 0.1 },
      },
      {
        code: 'ROOM_RENT_WAIVER',
        name: 'Room rent waiver',
        description: 'Removes the room rent limit for any room category.',
        pricing: { method: 'PERCENT_OF_BASE', value: 0.08 },
      },
    ],
    claimTypes: ['HOSPITALIZATION', 'DAY_CARE'],
  },

  {
    code: 'PA_SAFE_GUARD',
    type: 'PERSONAL_ACCIDENT',
    name: 'SafeGuard Personal Accident',
    tagline: 'Financial protection against life’s accidents',
    description:
      'Pays a lump sum on accidental death or permanent disability, with optional weekly income for temporary disability, medical expenses and hospital cash.',
    features: [
      'Sum insured from ₹5 lakh to ₹1 crore (up to 12× annual income)',
      'Accidental death and permanent disability: 100% of sum insured',
      'Worldwide, 24×7 cover',
      'Optional weekly benefit, hospital cash and education benefit',
    ],
    exclusions: [
      'Hazardous sports at a professional level',
      'Injury under the influence of alcohol or drugs',
      'Self-inflicted injury, war, nuclear risks',
      'Occupation class 4 (mining, explosives, professional athletes)',
    ],
    eligibility: { minAge: 18, maxAge: 70, eligibleOccupationClasses: [1, 2, 3] },
    options: {
      sumInsured: [5 * L, 10 * L, 25 * L, 50 * L, 1 * CR],
      paymentFrequencies: ['ANNUAL'],
    },
    rates: {
      ratePer1000ByClass: { 1: 0.6, 2: 0.9, 3: 1.5 },
      ageLoadings: [
        { minAge: 56, maxAge: 65, factor: 1.25 },
        { minAge: 66, maxAge: 70, factor: 1.5 },
      ],
      maxIncomeMultiple: 12,
    },
    taxRate: 0.18,
    riders: [
      {
        code: 'TEMPORARY_DISABILITY',
        name: 'Temporary disability',
        description: 'Weekly benefit of 1% of sum insured for up to 100 weeks.',
        pricing: { method: 'PERCENT_OF_BASE', value: 0.25 },
      },
      {
        code: 'MEDICAL_EXPENSES',
        name: 'Accident medical expenses',
        description: 'Reimburses accident treatment costs up to 10% of sum insured.',
        pricing: { method: 'PERCENT_OF_BASE', value: 0.15 },
      },
      {
        code: 'HOSPITAL_CASH',
        name: 'Hospital cash',
        description: '₹1,000 per day of hospitalisation, up to 30 days.',
        pricing: { method: 'FLAT', value: 1200 },
      },
      {
        code: 'EDUCATION_BENEFIT',
        name: 'Education benefit',
        description: '₹50,000 per child on accidental death.',
        pricing: { method: 'FLAT', value: 800 },
      },
    ],
    claimTypes: [
      'ACCIDENTAL_DEATH',
      'PERMANENT_DISABILITY',
      'TEMPORARY_DISABILITY',
      'ACCIDENT_MEDICAL_EXPENSES',
      'HOSPITAL_CASH',
    ],
  },

  {
    code: 'TERM_LIFE_PROTECT',
    type: 'TERM_LIFE',
    name: 'LifeProtect Term Plan',
    tagline: 'High life cover at a low premium',
    description:
      'Pure term life insurance: your nominee receives the sum assured if you pass away during the policy term. Pay annually or in instalments.',
    features: [
      'Life cover from ₹25 lakh to ₹5 crore',
      'Policy term 10 to 40 years (cover up to age 75)',
      'Pay annually, half-yearly, quarterly or monthly',
      'Optional accidental death, critical illness and waiver of premium riders',
    ],
    exclusions: ['Suicide within the first policy year', 'Death due to undisclosed medical conditions'],
    eligibility: { minAge: 18, maxAge: 65, maxMaturityAge: 75 },
    options: {
      sumInsured: [25 * L, 50 * L, 75 * L, 1 * CR, 1.5 * CR, 2 * CR, 3 * CR, 5 * CR],
      policyTermYears: [10, 15, 20, 25, 30, 35, 40],
      paymentFrequencies: ['ANNUAL', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY'],
    },
    rates: {
      ratePer1000ByAgeBand: [
        { minAge: 18, maxAge: 25, rate: 0.8 },
        { minAge: 26, maxAge: 30, rate: 0.95 },
        { minAge: 31, maxAge: 35, rate: 1.2 },
        { minAge: 36, maxAge: 40, rate: 1.65 },
        { minAge: 41, maxAge: 45, rate: 2.4 },
        { minAge: 46, maxAge: 50, rate: 3.6 },
        { minAge: 51, maxAge: 55, rate: 5.4 },
        { minAge: 56, maxAge: 65, rate: 8.0 },
      ],
      smokerFactor: 1.6,
      femaleFactor: 0.9,
      termFactors: [
        { maxTerm: 20, factor: 1.0 },
        { maxTerm: 30, factor: 1.05 },
        { maxTerm: 99, factor: 1.1 },
      ],
      incomeMultiples: [
        { minAge: 18, maxAge: 34, multiple: 25 },
        { minAge: 35, maxAge: 44, multiple: 20 },
        { minAge: 45, maxAge: 54, multiple: 15 },
        { minAge: 55, maxAge: 120, multiple: 10 },
      ],
      minAnnualIncome: 3 * L,
    },
    taxRate: 0,
    riders: [
      {
        code: 'ACCIDENTAL_DEATH_BENEFIT',
        name: 'Accidental death benefit',
        description: 'Extra payout equal to the sum assured (max ₹1 crore) on accidental death.',
        pricing: { method: 'PER_1000_SI', value: 0.1, cap: 1 * CR },
      },
      {
        code: 'WAIVER_OF_PREMIUM',
        name: 'Waiver of premium',
        description: 'Future premiums are waived on permanent disability.',
        pricing: { method: 'PERCENT_OF_BASE', value: 0.05 },
      },
      {
        code: 'CRITICAL_ILLNESS',
        name: 'Critical illness',
        description: 'Lump sum equal to the sum assured (max ₹25 lakh) on diagnosis of a critical illness.',
        pricing: { method: 'PER_1000_SI', value: 1.0, cap: 25 * L },
      },
    ],
    claimTypes: ['DEATH', 'ACCIDENTAL_DEATH_BENEFIT', 'CRITICAL_ILLNESS'],
  },

  {
    code: 'MOTOR_SECURE_DRIVE',
    type: 'MOTOR',
    name: 'SecureDrive Motor',
    tagline: 'Car and two-wheeler insurance with add-ons',
    description:
      'Third-party liability cover (mandatory by law) with optional own-damage cover for your car or two-wheeler. Keep your no claim bonus and add zero depreciation, roadside assistance and more.',
    features: [
      'Comprehensive or third-party-only cover',
      'No claim bonus up to 50% on own-damage premium',
      'Insured declared value (IDV) based on your vehicle’s age',
      'Add-ons: zero depreciation, roadside assistance, engine protect, owner-driver PA',
    ],
    exclusions: [
      'Driving without a valid licence or under the influence',
      'Normal wear and tear, mechanical breakdown',
      'Commercial use of a private vehicle',
      'Consequential losses',
    ],
    eligibility: { maxVehicleAgeYears: 15 },
    options: { paymentFrequencies: ['ANNUAL'] },
    rates: {
      idvDepreciation: [
        { maxAgeYears: 0.5, rate: 0.05 },
        { maxAgeYears: 1, rate: 0.15 },
        { maxAgeYears: 2, rate: 0.2 },
        { maxAgeYears: 3, rate: 0.3 },
        { maxAgeYears: 4, rate: 0.4 },
        { maxAgeYears: 5, rate: 0.5 },
      ],
      idvAfter5: { base: 0.5, perYear: 0.05, floor: 0.1 },
      thirdParty: {
        CAR: [
          { maxCC: 1000, amount: 2094 },
          { maxCC: 1500, amount: 3416 },
          { maxCC: null, amount: 7897 },
        ],
        TWO_WHEELER: [
          { maxCC: 75, amount: 538 },
          { maxCC: 150, amount: 714 },
          { maxCC: 350, amount: 1366 },
          { maxCC: null, amount: 2804 },
        ],
      },
      evEquivalentCC: { CAR: 1200, TWO_WHEELER: 120 },
      evThirdPartyFactor: 0.85,
      odRates: {
        CAR: [
          { maxCC: 1000, rate: 0.03127 },
          { maxCC: 1500, rate: 0.03283 },
          { maxCC: null, rate: 0.0344 },
        ],
        TWO_WHEELER: [
          { maxCC: 150, rate: 0.01708 },
          { maxCC: 350, rate: 0.01793 },
          { maxCC: null, rate: 0.01879 },
        ],
      },
      cityTierFactors: { 1: 1.05, 2: 1.0, 3: 0.95 },
      vehicleAgeLoadings: [
        { minAgeYears: 5, factor: 1.05 },
        { minAgeYears: 10, factor: 1.1 },
      ],
      ncbByClaimFreeYears: [0, 0.2, 0.25, 0.35, 0.45, 0.5],
    },
    taxRate: 0.18,
    riders: [
      {
        code: 'ZERO_DEP',
        name: 'Zero depreciation',
        description: 'Full cost of replaced parts without deducting depreciation.',
        pricing: { method: 'PERCENT_OF_OD', value: 0.15 },
        constraints: { coverTypes: ['COMPREHENSIVE'], maxVehicleAgeYears: 5 },
      },
      {
        code: 'ROADSIDE_ASSIST',
        name: 'Roadside assistance',
        description: 'Towing, flat tyre, battery jump-start and fuel delivery, 24×7.',
        pricing: { method: 'FLAT_BY_VEHICLE', value: { CAR: 499, TWO_WHEELER: 199 } },
        constraints: { coverTypes: ['COMPREHENSIVE'] },
      },
      {
        code: 'ENGINE_PROTECT',
        name: 'Engine protect',
        description: 'Covers engine damage from water ingress or oil leakage.',
        pricing: { method: 'PERCENT_OF_OD', value: 0.05 },
        constraints: { coverTypes: ['COMPREHENSIVE'], vehicleTypes: ['CAR'] },
      },
      {
        code: 'PA_OWNER_DRIVER',
        name: 'Owner-driver personal accident',
        description: '₹15 lakh accident cover for the registered owner-driver.',
        pricing: { method: 'FLAT', value: 375 },
      },
    ],
    claimTypes: ['OWN_DAMAGE', 'THEFT', 'THIRD_PARTY'],
  },
];
