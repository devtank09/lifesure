import { z } from 'zod';

export const ok = (res, data) => res.status(200).json({ data });
export const created = (res, data) => res.status(201).json({ data });
export const paginated = (res, data, { page, limit, total }) => res.status(200).json({ data, meta: { page, limit, total } });

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Returns { page, limit, skip } from a query object. */
export function parsePagination(query = {}) {
  const { page, limit } = paginationSchema.parse({ page: query.page, limit: query.limit });
  return { page, limit, skip: (page - 1) * limit };
}
