import { z } from 'zod';

const isoDate = z.coerce.date({ error: 'Tanggal tidak valid' });

const periodBase = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode minimal 2 karakter')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Kode hanya huruf besar, angka, garis bawah, dan dash'),
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(120),
  description: z.string().trim().max(1000).optional().nullable(),
  startsAt: isoDate,
  endsAt: isoDate,
  questionnaireVersionId: z.string().cuid('Versi kuesioner tidak valid'),
});

export const createPeriodSchema = periodBase.refine(
  (v) => new Date(v.endsAt) > new Date(v.startsAt),
  {
    message: 'Tanggal selesai harus setelah tanggal mulai',
    path: ['endsAt'],
  },
);

/** DRAFT periods only — status changes go through activate/close. */
export const updatePeriodSchema = periodBase
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada perubahan' });

export const listPeriodsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']).optional(),
  search: z.string().trim().max(120).optional(),
});
