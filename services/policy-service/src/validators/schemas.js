import { z } from 'zod';

const isoDate = z.iso.date('Use the format YYYY-MM-DD');
const text = (max = 120) => z.string().trim().min(1, 'Required').max(max);
const gender = z.enum(['MALE', 'FEMALE', 'OTHER']);

export const uuidParam = z.object({ id: z.uuid('Invalid id') });
export const jobParam = z.object({
  jobName: z.enum(['renewal-reminders', 'premium-due', 'lapse-check', 'expire-policies', 'expire-applications']),
});

export const createApplicationSchema = z.object({ quoteId: z.string().regex(/^[a-f0-9]{24}$/, 'Invalid quote id') });

const nominee = z.object({
  fullName: text(100),
  relationship: text(30),
  dateOfBirth: isoDate,
  sharePercent: z.number().gt(0).max(100),
  appointeeName: z.string().trim().max(100).optional().nullable(),
});
export const nomineesSchema = z.array(nominee).max(5);

const proposer = z
  .object({
    fullName: text(100),
    dateOfBirth: isoDate,
    gender,
    email: z.email(),
    phone: z.string().trim().regex(/^\+?\d{10,14}$/, 'Invalid phone number'),
    addressLine1: text(),
    city: text(60),
    state: text(60),
    pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  })
  .partial();

const insured = z.union([
  z.object({
    members: z.array(z.object({ fullName: text(100), relationship: text(20), dateOfBirth: isoDate, gender })).max(6),
  }),
  z.object({
    registrationNumber: z.string().trim().toUpperCase().regex(/^[A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{1,4}$/, 'Invalid registration number'),
    chassisNumber: z.string().trim().min(5).max(30),
    engineNumber: z.string().trim().min(5).max(30),
  }),
  z.object({ fullName: text(100), dateOfBirth: isoDate, gender, occupation: z.string().trim().max(80).optional() }),
]);

const yes = z.boolean().default(false);
const declarations = z.object({
  PREVIOUSLY_DECLINED: yes,
  HOSPITALIZED_LAST_2_YEARS: yes,
  MEDICAL_HISTORY: yes,
  TERMINAL_ILLNESS: yes,
  HAZARDOUS_HOBBY: yes,
  HAZARDOUS_SPORTS_PROFESSIONAL: yes,
  EXISTING_DISABILITY: yes,
  COMMERCIAL_USE: yes,
  VEHICLE_MODIFIED: yes,
  CLAIMS_LAST_3_YEARS: z.number().int().min(0).max(50).default(0),
});

export const updateApplicationSchema = z.object({
  proposerDetails: proposer.optional(),
  insuredDetails: insured.optional(),
  nominees: nomineesSchema.optional(),
  declarations: declarations.optional(),
});

export const decisionSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT']),
    loadingPercent: z.number().min(0).max(100).default(0),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.decision === 'APPROVE' || (v.notes && v.notes.length), {
    message: 'Notes are required when rejecting',
    path: ['notes'],
  });

const page = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const types = z.enum(['HEALTH', 'PERSONAL_ACCIDENT', 'TERM_LIFE', 'MOTOR']);

export const listApplicationsQuery = z.object({
  status: z.enum(['DRAFT', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'REJECTED', 'COMPLETED', 'EXPIRED', 'CANCELLED']).optional(),
  insuranceType: types.optional(),
  ...page,
});
export const listPoliciesQuery = z.object({
  status: z.enum(['ACTIVE', 'GRACE', 'LAPSED', 'CANCELLED', 'EXPIRED', 'CLAIMED']).optional(),
  insuranceType: types.optional(),
  q: z.string().trim().max(40).optional(),
  ...page,
});
export const cancelSchema = z.object({ reason: z.string().trim().min(3, 'Please give a reason').max(300) });

export const payablesQuery = z.object({
  purpose: z.enum(['NEW_POLICY', 'RENEWAL', 'PREMIUM']),
  applicationId: z.uuid().optional(),
  policyId: z.uuid().optional(),
  userId: z.uuid(),
});
