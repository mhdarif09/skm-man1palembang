import { z } from 'zod';

const SORTABLE = z.number().int().nonnegative('Urutan tidak boleh negatif').default(0);

/** Shared: a DRAFT version may be edited; PUBLISHED/ARCHIVED may not. */
export const editableVersionSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
});

export const publishVersionSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
});

/** Create a new questionnaire instrument (starts with one DRAFT version v1). */
export const createQuestionnaireSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode minimal 2 karakter')
    .max(32, 'Kode maksimal 32 karakter')
    .regex(/^[A-Z0-9_-]+$/, 'Kode hanya huruf besar, angka, garis bawah, dan dash'),
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(120),
  description: z.string().trim().max(1000).optional().nullable(),
});

/** Create a new DRAFT version of an existing questionnaire. */
export const createVersionSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
});

/** Add / edit an element within a DRAFT version. */
export const elementSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode elemen minimal 2 karakter')
    .max(32, 'Kode elemen maksimal 32 karakter')
    .regex(/^[A-Z0-9_-]+$/, 'Kode elemen hanya huruf besar, angka, garis bawah, dan dash'),
  name: z.string().trim().min(3, 'Nama elemen minimal 3 karakter').max(120),
  description: z.string().trim().max(500).optional().nullable(),
  sortOrder: SORTABLE,
  weight: z
    .number()
    .nonnegative('Bobot tidak boleh negatif')
    .max(1000, 'Bobot maksimal 1000')
    .default(1),
  isOfficialIkMElement: z.boolean().default(false),
});

/** Add a question within an element (DRAFT only). */
export const questionSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode soal minimal 2 karakter')
    .max(32, 'Kode soal maksimal 32 karakter')
    .regex(/^[A-Z0-9_-]+$/, 'Kode soal hanya huruf besar, angka, garis bawah, dan dash'),
  label: z.string().trim().min(3, 'Teks soal minimal 3 karakter').max(1000),
  helpText: z.string().trim().max(500).optional().nullable(),
  type: z.enum(['SINGLE_CHOICE', 'MULTI_CHOICE', 'TEXT', 'SCALE']),
  direction: z.enum(['POSITIVE', 'NEGATIVE']).default('POSITIVE'),
  isRequired: z.boolean().default(true),
  sortOrder: SORTABLE,
});

/** Edit a question (DRAFT only). */
export const updateQuestionSchema = questionSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada perubahan' });

/** Archive / un-archive a question (DRAFT only). */
export const archiveQuestionSchema = z.object({
  isArchived: z.boolean(),
});

/** Add / edit an answer option (DRAFT only). */
export const answerOptionSchema = z.object({
  label: z.string().trim().min(1, 'Teks opsi wajib diisi').max(120),
  score: z.number().int().default(0),
  sortOrder: SORTABLE,
});

export const updateAnswerOptionSchema = answerOptionSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada perubahan' });

/** Public survey response payload — no PII, ref is server-generated. */
export const submitResponseSchema = z.object({
  periodId: z.string().cuid('ID periode tidak valid'),
  honeypot: z.string().optional().default(''), // must be empty
  answers: z
    .array(
      z.object({
        questionId: z.string().cuid(),
        optionId: z.string().cuid().optional().nullable(),
        textValue: z.string().max(2000).optional().nullable(),
      }),
    )
    .min(1, 'Minimal satu jawaban'),
});

/** Pagination + filters for questionnaire/version listing. */
export const listQuestionnairesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
});

export const listVersionsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
});
