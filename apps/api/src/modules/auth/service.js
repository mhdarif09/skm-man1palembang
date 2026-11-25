import argon2 from 'argon2';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../utils/errors.js';

/**
 * Login throttling — in-memory sliding window keyed by ip+username.
 * Deliberately simple: the app runs as a single Node process (modular monolith).
 * A future multi-instance deployment would move this to the database/Redis.
 */
const attempts = new Map();
const WINDOW_MS = 60_000;

export function recordFailedAttempt(key) {
  const now = Date.now();
  const list = (attempts.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  attempts.set(key, list);
  return list.length;
}

export function clearAttempts(key) {
  attempts.delete(key);
}

/** Returns true when the key exceeded `max` attempts inside the window. */
export function isBlocked(key, max) {
  const now = Date.now();
  const list = (attempts.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  attempts.set(key, list);
  return list.length >= max;
}

/** Test helper — wipes state between test cases. */
export function resetThrottle() {
  attempts.clear();
}

/**
 * Verifies credentials.
 * Uses a constant-time-ish flow for unknown users (argon2 verify against a
 * fixed hash) so response timing does not reveal whether a username exists.
 */
export async function verifyCredentials(username, password) {
  const user = await prisma.user.findUnique({
    where: { username },
    include: { role: true },
  });

  if (!user) {
    // Dummy verify to keep timing comparable (argon2 verify on a real hash).
    await argon2.verify(await dummyHash(), password).catch(() => false);
    return { ok: false, reason: 'NOT_FOUND' };
  }

  if (!user.isActive) {
    return { ok: false, reason: 'INACTIVE' };
  }

  try {
    const valid = await argon2.verify(user.passwordHash, password);
    if (!valid) return { ok: false, reason: 'BAD_PASSWORD' };
  } catch {
    return { ok: false, reason: 'BAD_PASSWORD' };
  }

  return {
    ok: true,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role.name,
    },
    sessionVersion: user.sessionVersion,
  };
}

export async function setLastLogin(userId) {
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
}

export async function changePassword(userId, currentPassword, newPassword) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw AppError.notFound('Pengguna tidak ditemukan');

  const valid = await argon2.verify(user.passwordHash, currentPassword).catch(() => false);
  if (!valid) throw AppError.badRequest('INVALID_PASSWORD', 'Password saat ini salah');

  const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
  // Bumping sessionVersion invalidates every existing session cookie, including
  // the caller's — they must log in again with the new password.
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, sessionVersion: { increment: 1 } },
  });
  return updated.sessionVersion;
}

/** Invalidates all outstanding session cookies for a user (logout / admin reset). */
export async function bumpSessionVersion(userId) {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { sessionVersion: { increment: 1 } },
  });
  return updated.sessionVersion;
}

// Fixed hash used only for timing equalization on unknown usernames.
// Computed once at first use with the same argon2id parameters as real hashes;
// verify() always returns false for it, it never authenticates anyone.
let dummyHashPromise = null;
function dummyHash() {
  dummyHashPromise ??= argon2.hash('timing-equalization-only', { type: argon2.argon2id });
  return dummyHashPromise;
}
