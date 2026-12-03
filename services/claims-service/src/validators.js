import { z } from 'zod';
import { ALL_CLAIM_TYPES, DOC_TYPES } from './rules.js';

export const CLAIM_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED', 'APPROVED', 'REJECTED', 'SETTLED', 'WITHDRAWN'];

export const idParam = z.object({ id: z.uuid('Invalid id') });
export const docParams = z.object({ id: z.uuid('Invalid id'), docId: z.uuid('Invalid id') });

export const createClaimSchema = z.object({
  policyId: z.uuid('Invalid policy id'),
  claimType: z.enum(ALL_CLAIM_TYPES),
  incidentDate: z.iso.date('Use the format YYYY-MM-DD'),
  description: z.string().trim().min(10, 'Describe what happened (at least 10 characters)').max(2000),
  claimedAmount: z.number().positive('Must be more than 0').max(1_000_000_000),
  typeDetails: z.record(z.string(), z.unknown()).default({}),
  payeeDetails: z.object({
    name: z.string().trim().min(1, 'Required').max(100),
    accountNumber: z.string().regex(/^\d{6,18}$/, 'Account number must be 6–18 digits'),
    ifsc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code'),
  }),
  onBehalfOfNominee: z.boolean().default(false),
});

export const typesQuery = z.object({ policyId: z.uuid('Invalid policy id') });

export const listQuery = z.object({
  status: z.enum(CLAIM_STATUSES).optional(),
  assignedTo: z.union([z.literal('me'), z.literal('unassigned'), z.uuid()]).optional(),
  insuranceType: z.enum(['HEALTH', 'PERSONAL_ACCIDENT', 'TERM_LIFE', 'MOTOR']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const myListQuery = listQuery.pick({ status: true, page: true, limit: true });

export const documentSchema = z.object({ docType: z.enum(DOC_TYPES) });
export const noteSchema = z.object({ note: z.string().trim().min(1, 'Required').max(1000) });
export const assignSchema = z.object({ officerId: z.uuid('Invalid officer id') });

export const statusSchema = z.object({
  toStatus: z.enum(['UNDER_REVIEW', 'INFO_REQUESTED', 'APPROVED', 'REJECTED', 'SETTLED']),
  note: z.string().trim().max(1000).optional(),
  approvedAmount: z.number().positive().optional(),
  rejectionReason: z.string().trim().max(500).optional(),
});
