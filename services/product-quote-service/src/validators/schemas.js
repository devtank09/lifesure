import { z } from 'zod';

export const INSURANCE_TYPES = ['HEALTH', 'PERSONAL_ACCIDENT', 'TERM_LIFE', 'MOTOR'];
export const FREQUENCIES = ['ANNUAL', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY'];

const productCode = z.string().regex(/^[A-Z0-9_]{3,40}$/, 'Use 3–40 characters: A–Z, 0–9 and _');

export const codeParam = z.object({ code: productCode });
export const objectIdParam = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id') });

export const listProductsQuery = z.object({
  type: z.enum(INSURANCE_TYPES).optional(),
  includeInactive: z.enum(['true', 'false']).optional(),
});

/** Body of POST /api/quotes/calculate and POST /api/quotes. `input` is validated by the calculator. */
export const quoteRequestSchema = z.object({
  productCode,
  input: z.record(z.string(), z.unknown()),
  riders: z.array(z.string().max(40)).max(10).default([]),
  paymentFrequency: z.enum(FREQUENCIES).default('ANNUAL'),
});

export const listQuotesQuery = z.object({
  status: z.enum(['ACTIVE', 'EXPIRED', 'CONVERTED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------- admin product management
const riderSchema = z.object({
  code: productCode,
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).optional(),
  pricing: z.object({
    method: z.enum(['FLAT', 'PER_MEMBER', 'PERCENT_OF_BASE', 'PERCENT_OF_OD', 'PER_1000_SI', 'FLAT_BY_VEHICLE']),
    value: z.union([z.number().min(0), z.record(z.string(), z.number().min(0))]),
    cap: z.number().positive().optional(),
  }),
  constraints: z.record(z.string(), z.unknown()).optional(),
});

export const productSchema = z.object({
  code: productCode,
  type: z.enum(INSURANCE_TYPES),
  name: z.string().trim().min(1).max(80),
  tagline: z.string().trim().max(150).optional(),
  description: z.string().trim().max(2000).optional(),
  features: z.array(z.string().trim().max(200)).max(20).default([]),
  exclusions: z.array(z.string().trim().max(200)).max(20).default([]),
  eligibility: z.record(z.string(), z.unknown()).default({}),
  options: z.object({
    sumInsured: z.array(z.number().positive()).optional(),
    policyTermYears: z.array(z.number().int().positive()).optional(),
    paymentFrequencies: z.array(z.enum(FREQUENCIES)).min(1),
  }),
  rates: z.record(z.string(), z.unknown()),
  taxRate: z.number().min(0).max(0.5),
  riders: z.array(riderSchema).max(15).default([]),
  claimTypes: z.array(z.string().max(40)).default([]),
  isActive: z.boolean().default(true),
});

export const updateProductSchema = productSchema.omit({ code: true, type: true });
export const productStatusSchema = z.object({ isActive: z.boolean() });
