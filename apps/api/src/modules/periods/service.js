import { prisma } from '../../database/prisma.js';
import { AppError } from '../../utils/errors.js';
import { logAudit, AUDIT } from '../../utils/audit.js';
import { createPeriodSchema, updatePeriodSchema, listPeriodsQuery } from './schemas.js';

/**
 * Survey period lifecycle: DRAFT → ACTIVE → CLOSED.
 *
 * Rules:
 *  - A period must point at a PUBLISHED questionnaire version.
 *  - Only one period may be ACTIVE at a time (close the current one first).
 *  - Only DRAFT periods can be edited.
 *  - Activation is refused when the period window has already ended.
 */

const VERSION_SELECT = {
  id: true,
  version: true,
  status: true,
  questionnaire: { select: { id: true, code: true, name: true } },
};

async function assertVersionPublished(versionId) {
  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: versionId },
    select: VERSION_SELECT,
  });
  if (!version) throw AppError.notFound('Versi kuesioner tidak ditemukan');
  if (version.status !== 'PUBLISHED') {
    throw AppError.badRequest(
      'VERSION_NOT_PUBLISHED',
      'Periode hanya dapat menunjuk versi kuesioner yang sudah diterbitkan.',
    );
  }
  return version;
}

function toPeriodRow(p) {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    description: p.description,
    status: p.status,
    startsAt: p.startsAt,
    endsAt: p.endsAt,
    activatedAt: p.activatedAt,
    closedAt: p.closedAt,
    questionnaireVersion: p.questionnaireVersion,
    responseCount: p._count?.responses ?? undefined,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

const PERIOD_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  status: true,
  startsAt: true,
  endsAt: true,
  activatedAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  questionnaireVersion: { select: VERSION_SELECT },
  _count: { select: { responses: true } },
};

export async function listPeriods(query) {
  const q = listPeriodsQuery.parse(query);

  const where = {};
  if (q.status) where.status = q.status;
  if (q.search) {
    where.OR = [{ code: { contains: q.search } }, { name: { contains: q.search } }];
  }

  const [total, rows] = await Promise.all([
    prisma.surveyPeriod.count({ where }),
    prisma.surveyPeriod.findMany({
      where,
      select: PERIOD_SELECT,
      orderBy: { startsAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  return {
    data: rows.map(toPeriodRow),
    meta: {
      page: q.page,
      pageSize: q.pageSize,
      total,
      totalPages: q.pageSize > 0 ? Math.ceil(total / q.pageSize) : 0,
    },
  };
}

export async function getPeriod(id) {
  const period = await prisma.surveyPeriod.findUnique({
    where: { id },
    select: PERIOD_SELECT,
  });
  if (!period) throw AppError.notFound('Periode survei tidak ditemukan');
  return toPeriodRow(period);
}

export async function createPeriod(payload, userId, request) {
  const data = createPeriodSchema.parse(payload);
  const version = await assertVersionPublished(data.questionnaireVersionId);

  const existing = await prisma.surveyPeriod.findUnique({ where: { code: data.code } });
  if (existing) throw AppError.conflict('CODE_TAKEN', 'Kode periode sudah digunakan');

  const period = await prisma.surveyPeriod.create({
    data: {
      code: data.code,
      name: data.name,
      description: data.description ?? null,
      startsAt: new Date(data.startsAt),
      endsAt: new Date(data.endsAt),
      questionnaireVersionId: data.questionnaireVersionId,
      status: 'DRAFT',
    },
    select: PERIOD_SELECT,
  });

  await logAudit({
    action: AUDIT.PERIOD_CREATE,
    userId,
    entityType: 'SurveyPeriod',
    entityId: period.id,
    metadata: { code: data.code, versionId: version.id },
    request,
  });

  return toPeriodRow(period);
}

export async function updatePeriod(id, payload, userId, request) {
  const data = updatePeriodSchema.parse(payload);

  const period = await prisma.surveyPeriod.findUnique({ where: { id } });
  if (!period) throw AppError.notFound('Periode survei tidak ditemukan');
  if (period.status !== 'DRAFT') {
    throw AppError.forbidden('Hanya periode DRAFT yang dapat diubah');
  }

  if (data.questionnaireVersionId) {
    await assertVersionPublished(data.questionnaireVersionId);
  }

  const updated = await prisma.surveyPeriod.update({
    where: { id },
    data: {
      ...(data.code !== undefined && { code: data.code }),
      ...(data.name !== undefined && { name: data.name }),
      ...(data.description !== undefined && { description: data.description ?? null }),
      ...(data.startsAt !== undefined && { startsAt: new Date(data.startsAt) }),
      ...(data.endsAt !== undefined && { endsAt: new Date(data.endsAt) }),
      ...(data.questionnaireVersionId !== undefined && {
        questionnaireVersionId: data.questionnaireVersionId,
      }),
    },
    select: PERIOD_SELECT,
  });

  await logAudit({
    action: AUDIT.PERIOD_UPDATE,
    userId,
    entityType: 'SurveyPeriod',
    entityId: id,
    metadata: { code: updated.code, changed: Object.keys(data) },
    request,
  });

  return toPeriodRow(updated);
}

export async function activatePeriod(id, userId, request) {
  const period = await prisma.surveyPeriod.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      status: true,
      endsAt: true,
      questionnaireVersionId: true,
      questionnaireVersion: { select: VERSION_SELECT },
    },
  });
  if (!period) throw AppError.notFound('Periode survei tidak ditemukan');
  if (period.status === 'ACTIVE') {
    throw AppError.conflict('ALREADY_ACTIVE', 'Periode sudah aktif');
  }
  if (period.status !== 'DRAFT') {
    throw AppError.forbidden('Hanya periode DRAFT yang dapat diaktifkan');
  }
  if (period.questionnaireVersion.status !== 'PUBLISHED') {
    throw AppError.badRequest(
      'VERSION_NOT_PUBLISHED',
      'Periode hanya dapat diaktifkan dengan versi kuesioner terbit.',
    );
  }
  if (period.endsAt.getTime() <= Date.now()) {
    throw AppError.badRequest(
      'PERIOD_ENDED',
      'Periode sudah melewati tanggal selesai dan tidak dapat diaktifkan.',
    );
  }

  const activeCount = await prisma.surveyPeriod.count({ where: { status: 'ACTIVE' } });
  if (activeCount > 0) {
    throw AppError.conflict(
      'PERIOD_ACTIVE_EXISTS',
      'Masih ada periode aktif. Tutup periode tersebut terlebih dahulu.',
    );
  }

  const activated = await prisma.surveyPeriod.update({
    where: { id },
    data: { status: 'ACTIVE', activatedAt: new Date() },
    select: PERIOD_SELECT,
  });

  await logAudit({
    action: AUDIT.PERIOD_ACTIVATE,
    userId,
    entityType: 'SurveyPeriod',
    entityId: id,
    metadata: { code: activated.code, versionId: activated.questionnaireVersionId },
    request,
  });

  return toPeriodRow(activated);
}

export async function closePeriod(id, userId, request) {
  const period = await prisma.surveyPeriod.findUnique({ where: { id } });
  if (!period) throw AppError.notFound('Periode survei tidak ditemukan');
  if (period.status !== 'ACTIVE') {
    throw AppError.forbidden('Hanya periode aktif yang dapat ditutup');
  }

  const closed = await prisma.surveyPeriod.update({
    where: { id },
    data: { status: 'CLOSED', closedAt: new Date() },
    select: PERIOD_SELECT,
  });

  await logAudit({
    action: AUDIT.PERIOD_CLOSE,
    userId,
    entityType: 'SurveyPeriod',
    entityId: id,
    metadata: { code: closed.code },
    request,
  });

  return toPeriodRow(closed);
}
