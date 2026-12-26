import '../src/config/index.js';
import { PrismaClient } from '@prisma/client';

/**
 * Integration tests share the local dev database. If a real survey period is
 * ACTIVE, temporarily park it so lifecycle tests can own the single ACTIVE slot,
 * then restore it afterwards (even when a test fails).
 */
export default async function setup() {
  const prisma = new PrismaClient();
  let parked = [];
  try {
    parked = await prisma.surveyPeriod.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true },
    });
    if (parked.length > 0) {
      await prisma.surveyPeriod.updateMany({
        where: { id: { in: parked.map((p) => p.id) } },
        data: { status: 'DRAFT' },
      });
    }
  } finally {
    await prisma.$disconnect();
  }

  return async () => {
    if (parked.length === 0) return;
    const restore = new PrismaClient();
    try {
      await restore.surveyPeriod.updateMany({
        where: { id: { in: parked.map((p) => p.id) } },
        data: { status: 'ACTIVE' },
      });
    } finally {
      await restore.$disconnect();
    }
  };
}
