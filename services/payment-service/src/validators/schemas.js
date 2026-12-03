import { z } from 'zod';

export const PURPOSES = ['NEW_POLICY', 'RENEWAL', 'PREMIUM'];
export const STATUSES = ['CREATED', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'];

export const idParam = z.object({ id: z.uuid('Invalid id') });

export const createPaymentSchema = z
  .object({
    purpose: z.enum(PURPOSES),
    applicationId: z.uuid().optional(),
    policyId: z.uuid().optional(),
  })
  .refine((v) => (v.purpose === 'NEW_POLICY' ? !!v.applicationId : !!v.policyId), {
    message: 'NEW_POLICY needs applicationId; RENEWAL and PREMIUM need policyId',
    path: ['purpose'],
  });

export const idempotencyKeySchema = z
  .string({ error: 'Idempotency-Key header is required' })
  .trim()
  .min(8, 'Idempotency-Key must be 8–100 characters')
  .max(100, 'Idempotency-Key must be 8–100 characters');

export const confirmSchema = z.discriminatedUnion('method', [
  z.object({
    method: z.literal('CARD'),
    card: z.object({
      number: z
        .string()
        .transform((s) => s.replace(/\s+/g, ''))
        .pipe(z.string().regex(/^\d{16}$/, 'Card number must be 16 digits')),
      expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Use MM/YY'),
      cvv: z.string().regex(/^\d{3,4}$/, 'CVV must be 3 or 4 digits'),
      name: z.string().trim().min(1, 'Required').max(60),
    }),
  }),
  z.object({
    method: z.literal('UPI'),
    upiId: z.string().trim().regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'Enter a UPI id like name@bank'),
  }),
  z.object({
    method: z.literal('NETBANKING'),
    bankCode: z.string().trim().min(2).max(20),
  }),
]);

export const listQuery = z.object({
  status: z.enum(STATUSES).optional(),
  purpose: z.enum(PURPOSES).optional(),
  userId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const refundSchema = z.object({
  amount: z.number().positive(),
  reason: z.string().trim().min(3).max(300),
});
