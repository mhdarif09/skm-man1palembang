import { z } from 'zod';

const ROLE_NAMES = ['ADMIN', 'SUPERVISOR', 'VIEWER'];

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username minimal 3 karakter')
    .max(64, 'Username maksimal 64 karakter')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username hanya boleh huruf, angka, titik, garis bawah/dash'),
  fullName: z.string().trim().min(2, 'Nama lengkap wajib diisi').max(120),
  // Empty string from forms means "no email"; absent stays absent.
  email: z
    .email('Email tidak valid')
    .max(190)
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  role: z.enum(ROLE_NAMES, { message: 'Role tidak dikenal' }),
  password: z
    .string()
    .min(12, 'Password minimal 12 karakter')
    .max(200, 'Password terlalu panjang')
    .regex(/[a-z]/, 'Harus memuat huruf kecil')
    .regex(/[A-Z]/, 'Harus memuat huruf besar')
    .regex(/[0-9]/, 'Harus memuat angka'),
  isActive: z.boolean().default(true),
});

export const updateUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    // Empty string from forms means "no email".
    email: z
      .email('Email tidak valid')
      .max(190)
      .nullable()
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? null : v)),
    role: z.enum(ROLE_NAMES).optional(),
    isActive: z.boolean().optional(),
    // Admin-initiated password reset (optional).
    password: z
      .string()
      .min(12, 'Password minimal 12 karakter')
      .max(200)
      .regex(/[a-z]/, 'Harus memuat huruf kecil')
      .regex(/[A-Z]/, 'Harus memuat huruf besar')
      .regex(/[0-9]/, 'Harus memuat angka')
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada perubahan' });

export const listUsersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  role: z.enum(ROLE_NAMES).optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const listAuditQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(80).optional(),
  userId: z.string().trim().max(64).optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD')
    .optional()
    .transform((v) => (v ? new Date(`${v}T00:00:00.000Z`) : undefined)),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD')
    .optional()
    .transform((v) => (v ? new Date(`${v}T23:59:59.999Z`) : undefined)),
});

/** Shape returned for any user — never exposes passwordHash. */
export function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    email: u.email ?? null,
    role: typeof u.role === 'string' ? u.role : (u.role?.name ?? null),
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt ?? null,
    createdAt: u.createdAt,
  };
}
