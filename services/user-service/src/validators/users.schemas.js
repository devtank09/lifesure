import { z } from 'zod';

// ---------- building blocks
const email = z.string().trim().toLowerCase().pipe(z.email('Invalid email address'));
const password = z
  .string()
  .min(8, 'Must be at least 8 characters')
  .max(72, 'Must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Must contain a letter')
  .regex(/\d/, 'Must contain a digit');
const phone = z.string().trim().regex(/^\+?\d{10,14}$/, 'Invalid phone number');
const personName = z.string().trim().min(1, 'Required').max(50);
const gender = z.enum(['MALE', 'FEMALE', 'OTHER']);
const isoDate = z.iso.date('Use the format YYYY-MM-DD');
const notInFuture = (s) => new Date(`${s}T00:00:00Z`) <= new Date();

export function ageOn(dateOfBirth, on = new Date()) {
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  let age = on.getUTCFullYear() - dob.getUTCFullYear();
  const m = on.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && on.getUTCDate() < dob.getUTCDate())) age--;
  return age;
}

export const uuidParam = z.object({ id: z.uuid('Invalid id') });
export const docParam = z.object({ docId: z.uuid('Invalid id') });
export const userDocParams = z.object({ id: z.uuid('Invalid id'), docId: z.uuid('Invalid id') });

// ---------- auth
export const registerSchema = z.object({
  email,
  phone: phone.optional(),
  password,
  firstName: personName,
  lastName: personName,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Required'),
});

// ---------- profile
export const updateProfileSchema = z
  .object({
    phone,
    firstName: personName,
    lastName: personName,
    dateOfBirth: isoDate.refine((s) => ageOn(s) >= 18 && ageOn(s) <= 100, 'You must be between 18 and 100 years old'),
    gender,
    addressLine1: z.string().trim().min(1).max(120),
    addressLine2: z.string().trim().max(120),
    city: z.string().trim().min(1).max(60),
    state: z.string().trim().min(1).max(60),
    pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
    occupation: z.string().trim().min(1).max(80),
    occupationClass: z.number().int().min(1).max(4),
    annualIncome: z.number().min(0).max(10_000_000_000),
  })
  .partial();

// ---------- family members
export const familyMemberSchema = z.object({
  fullName: z.string().trim().min(1, 'Required').max(100),
  relationship: z.enum(['SPOUSE', 'SON', 'DAUGHTER', 'FATHER', 'MOTHER', 'OTHER']),
  dateOfBirth: isoDate.refine(notInFuture, 'Date of birth cannot be in the future'),
  gender,
});
export const updateFamilyMemberSchema = familyMemberSchema.partial();

// ---------- KYC
export const kycUploadSchema = z.object({
  docType: z.enum(['ID_PROOF', 'ADDRESS_PROOF', 'PHOTO']),
});

// ---------- admin
export const listUsersQuery = z.object({
  role: z.enum(['CUSTOMER', 'CLAIMS_OFFICER', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  kycStatus: z.enum(['NOT_STARTED', 'VERIFIED', 'REJECTED']).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createStaffSchema = z.object({
  email,
  password,
  role: z.enum(['CLAIMS_OFFICER', 'ADMIN']),
  firstName: personName,
  lastName: personName,
  phone: phone.optional(),
});

export const userStatusSchema = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) });

export const kycDecisionSchema = z
  .object({
    kycStatus: z.enum(['VERIFIED', 'REJECTED']),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.kycStatus !== 'REJECTED' || (v.reason && v.reason.length > 0), {
    message: 'A reason is required when rejecting KYC',
    path: ['reason'],
  });
