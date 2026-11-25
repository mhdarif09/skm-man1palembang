import { z } from 'zod';

export const listResponsesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  periodId: z.string().cuid().optional(),
  source: z.enum(['WEB', 'IMPORT']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const exportResponsesQuery = z.object({
  format: z.enum(['csv', 'xlsx']).default('csv'),
  periodId: z.string().cuid().optional(),
  source: z.enum(['WEB', 'IMPORT']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
