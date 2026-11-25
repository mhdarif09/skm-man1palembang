import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

/**
 * Idempotent seed: roles + initial administrator.
 * Safe to run multiple times — existing rows are left untouched.
 *
 * Usage: npm run db:seed
 *
 * Credentials for the first admin (override via env):
 *   SEED_ADMIN_USERNAME (default: admin)
 *   SEED_ADMIN_PASSWORD (default: a generated password printed once)
 */
const prisma = new PrismaClient();

const ROLES = [
  { name: 'ADMIN', description: 'Akses penuh termasuk pengguna dan impor' },
  { name: 'SUPERVISOR', description: 'Baca penuh, ekspor, menjalankan kalkulasi' },
  { name: 'VIEWER', description: 'Hanya baca dashboard dan laporan' },
];

function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

async function main() {
  console.log('Seeding roles…');
  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { description: role.description },
      create: role,
    });
  }

  const adminRole = await prisma.role.findUnique({ where: { name: 'ADMIN' } });
  if (!adminRole) throw new Error('ADMIN role missing after upsert');

  const username = process.env.SEED_ADMIN_USERNAME || 'admin';
  const existing = await prisma.user.findUnique({ where: { username } });

  if (existing) {
    console.log(`Admin user "${username}" already exists — not modified.`);
    return;
  }

  const password = process.env.SEED_ADMIN_PASSWORD || generatePassword();
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  await prisma.user.create({
    data: {
      roleId: adminRole.id,
      username,
      fullName: 'Administrator SKM',
      passwordHash,
      isActive: true,
    },
  });

  console.log('──────────────────────────────────────────────');
  console.log(` Admin user created: ${username}`);
  console.log(` Password:            ${password}`);
  console.log('  (change it after first login — shown only once)');
  console.log('──────────────────────────────────────────────');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
