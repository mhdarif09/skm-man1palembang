import { z } from 'zod';

/** Common pagination query: page (1-based) + pageSize with hard cap. */
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Converts pagination to Prisma skip/take and returns helpers.
 * @param {{page:number,pageSize:number}} q
 */
export function paginate(q) {
  return {
    skip: (q.page - 1) * q.pageSize,
    take: q.pageSize,
    page: q.page,
    pageSize: q.pageSize,
  };
}

/** ISO date (YYYY-MM-DD) query param, optional. */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD')
  .transform((v) => new Date(`${v}T00:00:00.000Z`));
