import { PrismaClient } from '@prisma/client';
import { isTest } from '../config/index.js';

/**
 * Single Prisma client for the process (connection pooling lives in Prisma).
 * Import `prisma` from services; never instantiate a new client elsewhere.
 */
const globalForPrisma = globalThis;

function createClient() {
  return new PrismaClient({
    log: isTest ? ['error'] : ['warn', 'error'],
  });
}

export const prisma = globalForPrisma.__skmPrisma ?? createClient();

if (!isTest) {
  globalForPrisma.__skmPrisma = prisma;
}

/**
 * Run `fn` inside a Prisma transaction.
 * Any throw rolls back — used by imports, period activation, calculation runs.
 * @template T
 * @param {(tx: import('@prisma/client').Prisma.TransactionClient) => Promise<T>} fn
 * @param {{ maxWait?: number, timeout?: number }} [options]
 * @returns {Promise<T>}
 */
export function withTransaction(fn, options) {
  return prisma.$transaction(fn, options);
}

/** Liveness probe for /ready — never throws. */
export async function pingDatabase() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

/** Graceful shutdown helper. */
export async function disconnectDatabase() {
  await prisma.$disconnect();
}
