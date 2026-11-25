import { z } from 'zod';

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username minimal 3 karakter')
    .max(64, 'Username maksimal 64 karakter'),
  password: z.string().min(1, 'Password wajib diisi').max(200, 'Password terlalu panjang'),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Password saat ini wajib diisi').max(200),
    newPassword: z
      .string()
      .min(12, 'Password baru minimal 12 karakter')
      .max(200, 'Password terlalu panjang')
      .regex(/[a-z]/, 'Harus memuat huruf kecil')
      .regex(/[A-Z]/, 'Harus memuat huruf besar')
      .regex(/[0-9]/, 'Harus memuat angka'),
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Password baru harus berbeda dari password saat ini',
    path: ['newPassword'],
  });

/** Public shape of the session user — never includes passwordHash. */
export const publicUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  fullName: z.string(),
  role: z.string(),
});
