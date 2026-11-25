import { z } from 'zod';

export const importBatchListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['DRY_RUN', 'COMMITTED', 'ROLLED_BACK', 'FAILED']).optional(),
});
