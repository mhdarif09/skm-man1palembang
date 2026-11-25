import crypto from 'node:crypto';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../utils/errors.js';
import { logAudit, AUDIT } from '../../utils/audit.js';
import {
  createQuestionnaireSchema,
  createVersionSchema,
  publishVersionSchema,
  editableVersionSchema,
  elementSchema,
  questionSchema,
  updateQuestionSchema,
  archiveQuestionSchema,
  answerOptionSchema,
  updateAnswerOptionSchema,
  submitResponseSchema,
  listQuestionnairesQuery,
  listVersionsQuery,
} from './schemas.js';

/**
 * Questionnaire / survey engine service.
 *
 * Versioning rules:
 *   - A questionnaire has many versions. Exactly one DRAFT may exist at a time.
 *   - Publishing freezes a DRAFT → PUBLISHED (immutable from then on).
 *   - A SurveyPeriod references exactly one QuestionnaireVersion.
 *   - Public surveys serve the version tied to the ACTIVE period.
 */

// ── Questionnaire instruments ──────────────────────────────────────────────

export async function listQuestionnaires(userId, query) {
  const q = listQuestionnairesQuery.parse(query);

  const where = {};
  if (q.search) {
    where.OR = [{ code: { contains: q.search } }, { name: { contains: q.search } }];
  }
  if (q.status) where.status = q.status; // status is on QuestionnaireVersion, not Questionnaire

  // Questionnaire itself has no status field; versions carry status.
  // Filter is applied on versions via the relation when needed — keep listing simple here.
  const [total, rows] = await Promise.all([
    prisma.questionnaire.count({ where }),
    prisma.questionnaire.findMany({
      where,
      include: {
        versions: {
          orderBy: { version: 'desc' },
          take: 1,
          select: { id: true, version: true, status: true, publishedAt: true },
        },
        _count: { select: { versions: true } },
      },
      orderBy: { updatedAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  return {
    data: rows.map((q) => ({
      id: q.id,
      code: q.code,
      name: q.name,
      description: q.description,
      versionCount: q._count.versions,
      latest: q.versions[0] ?? null,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
    })),
    meta: {
      page: q.page,
      pageSize: q.pageSize,
      total,
      totalPages: q.pageSize > 0 ? Math.ceil(total / q.pageSize) : 0,
    },
  };
}

export async function getQuestionnaire(id) {
  const q = await prisma.questionnaire.findUnique({
    where: { id },
    include: {
      versions: {
        orderBy: { version: 'desc' },
        include: {
          _count: { select: { elements: true } },
          periods: { select: { id: true, code: true, status: true } },
        },
      },
    },
  });
  if (!q) throw AppError.notFound('Kuesioner tidak ditemukan');
  return q;
}

export async function createQuestionnaire(payload, userId, request) {
  const data = createQuestionnaireSchema.parse(payload);

  const existing = await prisma.questionnaire.findUnique({ where: { code: data.code } });
  if (existing) throw AppError.conflict('CODE_TAKEN', 'Kode kuesioner sudah digunakan');

  const questionnaire = await prisma.questionnaire.create({
    data: {
      code: data.code,
      name: data.name,
      description: data.description ?? null,
    },
  });

  // Bootstrap version 1 as DRAFT.
  const version = await prisma.questionnaireVersion.create({
    data: {
      questionnaireId: questionnaire.id,
      version: 1,
      status: 'DRAFT',
    },
  });

  await logAudit({
    action: AUDIT.QUESTIONNAIRE_CREATE,
    userId,
    entityType: 'Questionnaire',
    entityId: questionnaire.id,
    metadata: { code: data.code, versionId: version.id },
    request,
  });

  return { questionnaire, version };
}

// ── Versions ───────────────────────────────────────────────────────────────

export async function listVersions(questionnaireId, query) {
  const q = listVersionsQuery.parse(query);

  const where = { questionnaireId };
  if (q.status) where.status = q.status;

  const [total, rows] = await Promise.all([
    prisma.questionnaireVersion.count({ where }),
    prisma.questionnaireVersion.findMany({
      where,
      include: {
        _count: { select: { elements: true } },
        publishedBy: { select: { id: true, username: true, fullName: true } },
      },
      orderBy: { version: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  return {
    data: rows.map((v) => ({
      id: v.id,
      version: v.version,
      status: v.status,
      notes: v.notes,
      publishedAt: v.publishedAt,
      publishedBy: v.publishedBy,
      elementCount: v._count.elements,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
    })),
    meta: {
      page: q.page,
      pageSize: q.pageSize,
      total,
      totalPages: q.pageSize > 0 ? Math.ceil(total / q.pageSize) : 0,
    },
  };
}

export async function createDraftVersion(questionnaireId, payload, userId, request) {
  const data = createVersionSchema.parse(payload);

  const questionnaire = await prisma.questionnaire.findUnique({
    where: { id: questionnaireId },
    include: {
      versions: {
        where: { status: 'DRAFT' },
        select: { id: true, version: true },
      },
    },
  });
  if (!questionnaire) throw AppError.notFound('Kuesioner tidak ditemukan');

  // Only one DRAFT at a time.
  if (questionnaire.versions.length > 0) {
    throw AppError.conflict(
      'DRAFT_EXISTS',
      'Versi DRAFT sudah ada. Selesaikan (terbitkan atau hapus) dulu sebelum membuat versi baru.',
    );
  }

  const latestPublished = await prisma.questionnaireVersion.findFirst({
    where: { questionnaireId, status: 'PUBLISHED' },
    orderBy: { version: 'desc' },
  });

  const nextVersion = (latestPublished?.version ?? 0) + 1;

  const version = await prisma.questionnaireVersion.create({
    data: {
      questionnaireId,
      version: nextVersion,
      status: 'DRAFT',
      notes: data.notes ?? null,
    },
    include: { elements: { orderBy: { sortOrder: 'asc' } } },
  });

  await logAudit({
    action: AUDIT.QUESTIONNAIRE_VERSION_CREATE,
    userId,
    entityType: 'QuestionnaireVersion',
    entityId: version.id,
    metadata: { questionnaireId, version: nextVersion },
    request,
  });

  return version;
}

export async function getVersionTree(versionId) {
  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: versionId },
    include: {
      questionnaire: { select: { id: true, code: true, name: true } },
      elements: {
        orderBy: { sortOrder: 'asc' },
        include: {
          questions: {
            orderBy: { sortOrder: 'asc' },
            include: {
              answerOptions: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
            },
          },
        },
      },
    },
  });
  if (!version) throw AppError.notFound('Versi kuesioner tidak ditemukan');

  return {
    id: version.id,
    questionnaire: version.questionnaire,
    version: version.version,
    status: version.status,
    notes: version.notes,
    publishedAt: version.publishedAt,
    elements: version.elements.map((el) => ({
      id: el.id,
      code: el.code,
      name: el.name,
      description: el.description,
      sortOrder: el.sortOrder,
      weight: el.weight,
      isOfficialIkMElement: el.isOfficialIkMElement,
      questions: el.questions.map((q) => ({
        id: q.id,
        code: q.code,
        label: q.label,
        helpText: q.helpText,
        type: q.type,
        direction: q.direction,
        isRequired: q.isRequired,
        isArchived: q.isArchived,
        sortOrder: q.sortOrder,
        answerOptions: q.answerOptions.map((o) => ({
          id: o.id,
          label: o.label,
          score: o.score,
          sortOrder: o.sortOrder,
        })),
      })),
    })),
  };
}

export async function updateVersion(versionId, payload, userId, request) {
  const data = editableVersionSchema.parse(payload);

  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: versionId },
    include: { questionnaire: true },
  });
  if (!version) throw AppError.notFound('Versi kuesioner tidak ditemukan');
  if (version.status !== 'DRAFT') {
    throw AppError.forbidden('Hanya versi DRAFT yang dapat diubah');
  }

  const updated = await prisma.questionnaireVersion.update({
    where: { id: versionId },
    data: { notes: data.notes ?? null },
    include: { questionnaire: true },
  });

  await logAudit({
    action: AUDIT.QUESTIONNAIRE_VERSION_CREATE, // reuse closest action
    userId,
    entityType: 'QuestionnaireVersion',
    entityId: versionId,
    metadata: { questionnaireId: version.questionnaireId, version: version.version },
    request,
  });

  return updated;
}

export async function publishVersion(versionId, payload, userId, request) {
  const data = publishVersionSchema.parse(payload);

  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: versionId },
    include: {
      questionnaire: true,
      elements: {
        include: {
          questions: { where: { isArchived: false }, include: { answerOptions: true } },
        },
      },
    },
  });
  if (!version) throw AppError.notFound('Versi kuesioner tidak ditemukan');
  if (version.status !== 'DRAFT') {
    throw AppError.forbidden('Hanya versi DRAFT yang dapat diterbitkan');
  }

  // Publish gate: at least one element, each with at least one non-archived question,
  // each SINGLE_CHOICE/MULTI_CHOICE/SCALE question must have ≥1 active option.
  if (version.elements.length === 0) {
    throw AppError.badRequest('VERSION_EMPTY', 'Tidak dapat menerbitkan versi tanpa elemen.');
  }

  for (const el of version.elements) {
    const activeQuestions = el.questions.filter((q) => !q.isArchived);
    if (activeQuestions.length === 0) {
      throw AppError.badRequest(
        'ELEMENT_EMPTY',
        `Elemen "${el.code}" tidak memiliki soal yang aktif.`,
      );
    }
    for (const q of activeQuestions) {
      if (q.type !== 'TEXT' && q.answerOptions.length === 0) {
        throw AppError.badRequest(
          'QUESTION_NO_OPTIONS',
          `Soal "${q.code}" (${q.type}) butuh minimal satu opsi jawaban.`,
        );
      }
    }
  }

  const published = await prisma.$transaction(async (tx) => {
    const updated = await tx.questionnaireVersion.update({
      where: { id: versionId },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        publishedById: userId,
        notes: data.notes ?? version.notes,
      },
    });

    // Mark all other published versions of this questionnaire as ARCHIVED
    // (only the latest published is "live" for new periods; old ones stay for reference).
    await tx.questionnaireVersion.updateMany({
      where: {
        questionnaireId: version.questionnaireId,
        id: { not: versionId },
        status: 'PUBLISHED',
      },
      data: { status: 'ARCHIVED' },
    });

    return updated;
  });

  await logAudit({
    action: AUDIT.QUESTIONNAIRE_VERSION_PUBLISH,
    userId,
    entityType: 'QuestionnaireVersion',
    entityId: versionId,
    metadata: {
      questionnaireId: version.questionnaireId,
      version: version.version,
      elementCount: version.elements.length,
    },
    request,
  });

  return published;
}

// ── Elements ───────────────────────────────────────────────────────────────

export async function addElement(versionId, payload, userId, request) {
  const data = elementSchema.parse(payload);

  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: versionId },
  });
  if (!version) throw AppError.notFound('Versi kuesioner tidak ditemukan');
  if (version.status !== 'DRAFT') {
    throw AppError.forbidden('Elemen hanya dapat ditambah pada versi DRAFT');
  }

  const existing = await prisma.questionnaireElement.findFirst({
    where: { questionnaireVersionId: versionId, code: data.code },
  });
  if (existing) throw AppError.conflict('ELEMENT_CODE_TAKEN', 'Kode elemen sudah ada di versi ini');

  const maxOrder = await prisma.questionnaireElement.aggregate({
    where: { questionnaireVersionId: versionId },
    _max: { sortOrder: true },
  });

  const element = await prisma.questionnaireElement.create({
    data: {
      questionnaireVersionId: versionId,
      code: data.code,
      name: data.name,
      description: data.description,
      sortOrder: data.sortOrder ?? (maxOrder._max.sortOrder ?? 0) + 1,
      weight: data.weight,
      isOfficialIkMElement: data.isOfficialIkMElement,
    },
  });

  await logAudit({
    action: AUDIT.QUESTION_UPDATE, // closest existing action
    userId,
    entityType: 'QuestionnaireElement',
    entityId: element.id,
    metadata: { versionId, code: data.code },
    request,
  });

  return element;
}

export async function updateElement(versionId, elementId, payload, userId, request) {
  const data = elementSchema.parse(payload);

  const version = await prisma.questionnaireVersion.findUnique({ where: { id: versionId } });
  if (!version || version.status !== 'DRAFT') {
    throw AppError.forbidden('Elemen hanya dapat diubah pada versi DRAFT');
  }

  const element = await prisma.questionnaireElement.findUnique({ where: { id: elementId } });
  if (!element || element.questionnaireVersionId !== versionId) {
    throw AppError.notFound('Elemen tidak ditemukan');
  }

  const updated = await prisma.questionnaireElement.update({
    where: { id: elementId },
    data: {
      code: data.code,
      name: data.name,
      description: data.description,
      sortOrder: data.sortOrder,
      weight: data.weight,
      isOfficialIkMElement: data.isOfficialIkMElement,
    },
  });

  await logAudit({
    action: AUDIT.QUESTION_UPDATE,
    userId,
    entityType: 'QuestionnaireElement',
    entityId: elementId,
    metadata: { versionId, code: data.code },
    request,
  });

  return updated;
}

// ── Questions ──────────────────────────────────────────────────────────────

export async function addQuestion(versionId, elementId, payload, userId, request) {
  const data = questionSchema.parse(payload);

  const version = await prisma.questionnaireVersion.findUnique({ where: { id: versionId } });
  if (!version || version.status !== 'DRAFT') {
    throw AppError.forbidden('Soal hanya dapat ditambah pada versi DRAFT');
  }

  const element = await prisma.questionnaireElement.findUnique({ where: { id: elementId } });
  if (!element || element.questionnaireVersionId !== versionId) {
    throw AppError.notFound('Elemen tidak ditemukan');
  }

  const existing = await prisma.question.findFirst({
    where: { questionnaireElementId: elementId, code: data.code },
  });
  if (existing) throw AppError.conflict('QUESTION_CODE_TAKEN', 'Kode soal sudah ada di elemen ini');

  const maxOrder = await prisma.question.aggregate({
    where: { questionnaireElementId: elementId },
    _max: { sortOrder: true },
  });

  const question = await prisma.question.create({
    data: {
      questionnaireElementId: elementId,
      code: data.code,
      label: data.label,
      helpText: data.helpText ?? null,
      type: data.type,
      direction: data.direction,
      isRequired: data.isRequired,
      sortOrder: data.sortOrder ?? (maxOrder._max.sortOrder ?? 0) + 1,
    },
  });

  await logAudit({
    action: AUDIT.QUESTION_UPDATE,
    userId,
    entityType: 'Question',
    entityId: question.id,
    metadata: { elementId, code: data.code },
    request,
  });

  return question;
}

export async function updateQuestion(questionId, payload, userId, request) {
  const data = updateQuestionSchema.parse(payload);

  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: { element: true },
  });
  if (!question) throw AppError.notFound('Soal tidak ditemukan');

  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: question.element.questionnaireVersionId },
  });
  if (!version || version.status !== 'DRAFT') {
    throw AppError.forbidden('Soal hanya dapat diubah pada versi DRAFT');
  }

  const updated = await prisma.question.update({
    where: { id: questionId },
    data: {
      ...(data.code !== undefined && { code: data.code }),
      ...(data.label !== undefined && { label: data.label }),
      ...(data.helpText !== undefined && { helpText: data.helpText ?? null }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.direction !== undefined && { direction: data.direction }),
      ...(data.isRequired !== undefined && { isRequired: data.isRequired }),
      ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
    },
  });

  await logAudit({
    action: AUDIT.QUESTION_UPDATE,
    userId,
    entityType: 'Question',
    entityId: questionId,
    metadata: { elementId: question.questionnaireElementId, changed: Object.keys(data) },
    request,
  });

  return updated;
}

export async function archiveQuestion(questionId, payload, userId, request) {
  const data = archiveQuestionSchema.parse(payload);

  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: { element: true },
  });
  if (!question) throw AppError.notFound('Soal tidak ditemukan');

  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: question.element.questionnaireVersionId },
  });
  if (!version || version.status !== 'DRAFT') {
    throw AppError.forbidden('Soal hanya dapat diarsipkan pada versi DRAFT');
  }

  const updated = await prisma.question.update({
    where: { id: questionId },
    data: { isArchived: data.isArchived },
  });

  await logAudit({
    action: AUDIT.QUESTION_ARCHIVE,
    userId,
    entityType: 'Question',
    entityId: questionId,
    metadata: {
      elementId: question.questionnaireElementId,
      isArchived: data.isArchived,
    },
    request,
  });

  return updated;
}

// ── Answer options ─────────────────────────────────────────────────────────

export async function addAnswerOption(questionId, payload, userId, request) {
  const data = answerOptionSchema.parse(payload);

  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: { element: true },
  });
  if (!question) throw AppError.notFound('Soal tidak ditemukan');

  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: question.element.questionnaireVersionId },
  });
  if (!version || version.status !== 'DRAFT') {
    throw AppError.forbidden('Opsi hanya dapat ditambah pada versi DRAFT');
  }

  if (question.type === 'TEXT') {
    throw AppError.badRequest('TEXT_NO_OPTIONS', 'Soal teks tidak memerlukan opsi jawaban');
  }

  const existing = await prisma.answerOption.findFirst({
    where: { questionId, label: data.label },
  });
  if (existing) throw AppError.conflict('OPTION_LABEL_TAKEN', 'Label opsi sudah ada di soal ini');

  const maxOrder = await prisma.answerOption.aggregate({
    where: { questionId },
    _max: { sortOrder: true },
  });

  const option = await prisma.answerOption.create({
    data: {
      questionId,
      label: data.label,
      score: data.score,
      sortOrder: data.sortOrder ?? (maxOrder._max.sortOrder ?? 0) + 1,
    },
  });

  await logAudit({
    action: AUDIT.QUESTION_UPDATE,
    userId,
    entityType: 'AnswerOption',
    entityId: option.id,
    metadata: { questionId, label: data.label },
    request,
  });

  return option;
}

export async function updateAnswerOption(optionId, payload, userId, request) {
  const data = updateAnswerOptionSchema.parse(payload);

  const option = await prisma.answerOption.findUnique({
    where: { id: optionId },
    include: { question: { include: { element: true } } },
  });
  if (!option) throw AppError.notFound('Opsi tidak ditemukan');

  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: option.question.element.questionnaireVersionId },
  });
  if (!version || version.status !== 'DRAFT') {
    throw AppError.forbidden('Opsi hanya dapat diubah pada versi DRAFT');
  }

  const updated = await prisma.answerOption.update({
    where: { id: optionId },
    data: {
      ...(data.label !== undefined && { label: data.label }),
      ...(data.score !== undefined && { score: data.score }),
      ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),
    },
  });

  await logAudit({
    action: AUDIT.QUESTION_UPDATE,
    userId,
    entityType: 'AnswerOption',
    entityId: optionId,
    metadata: { questionId: option.questionId, changed: Object.keys(data) },
    request,
  });

  return updated;
}

// ── Public survey payload ──────────────────────────────────────────────────

export async function getActiveSurvey() {
  const period = await prisma.surveyPeriod.findFirst({
    where: { status: 'ACTIVE' },
    include: {
      questionnaireVersion: {
        include: {
          elements: {
            orderBy: { sortOrder: 'asc' },
            include: {
              questions: {
                where: { isArchived: false },
                orderBy: { sortOrder: 'asc' },
                include: {
                  answerOptions: {
                    where: { isActive: true },
                    orderBy: { sortOrder: 'asc' },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!period) throw AppError.notFound('Tidak ada periode survei yang aktif');

  const version = period.questionnaireVersion;
  if (version.status !== 'PUBLISHED') {
    throw AppError.badRequest(
      'VERSION_NOT_PUBLISHED',
      'Versi kuesioner periode aktif belum diterbitkan.',
    );
  }

  return {
    period: {
      id: period.id,
      code: period.code,
      name: period.name,
      description: period.description,
      startsAt: period.startsAt,
      endsAt: period.endsAt,
    },
    questionnaire: {
      id: version.id,
      version: version.version,
      status: version.status,
      elements: version.elements.map((el) => ({
        id: el.id,
        code: el.code,
        name: el.name,
        description: el.description,
        sortOrder: el.sortOrder,
        weight: el.weight,
        questions: el.questions.map((q) => ({
          id: q.id,
          code: q.code,
          label: q.label,
          helpText: q.helpText,
          type: q.type,
          direction: q.direction,
          isRequired: q.isRequired,
          sortOrder: q.sortOrder,
          answerOptions: q.answerOptions.map((o) => ({
            id: o.id,
            label: o.label,
            score: o.score,
            sortOrder: o.sortOrder,
          })),
        })),
      })),
    },
  };
}

// ── Public submission ──────────────────────────────────────────────────────

export async function submitResponse(payload, request) {
  const data = submitResponseSchema.parse(payload);

  // Honeypot: any value → treat as spam, discard silently with a normal-looking
  // reference so bots learn nothing (nothing is written to the database).
  if (data.honeypot && data.honeypot.trim() !== '') {
    const decoyRef = `SKM-${Buffer.from(crypto.randomBytes(12)).toString('base64url')}`;
    return { accepted: true, duplicate: false, submissionRef: decoyRef, spam: true };
  }

  const period = await prisma.surveyPeriod.findUnique({
    where: { id: data.periodId },
    include: {
      questionnaireVersion: {
        include: {
          elements: {
            include: {
              questions: {
                include: { answerOptions: true },
              },
            },
          },
        },
      },
    },
  });
  if (!period) throw AppError.notFound('Periode survei tidak ditemukan');
  if (period.status !== 'ACTIVE') {
    throw AppError.badRequest('PERIOD_NOT_ACTIVE', 'Periode survei tidak aktif');
  }
  if (period.questionnaireVersion.status !== 'PUBLISHED') {
    throw AppError.badRequest('VERSION_NOT_PUBLISHED', 'Kuesioner belum diterbitkan');
  }

  // Build a lookup of the live version tree (type, direction, options).
  const questionMap = new Map();
  const optionMap = new Map(); // optionId → { questionId, isActive }
  for (const el of period.questionnaireVersion.elements) {
    for (const q of el.questions) {
      questionMap.set(q.id, q);
      for (const o of q.answerOptions)
        optionMap.set(o.id, { questionId: q.id, isActive: o.isActive });
    }
  }

  // Validate every answer against the live version tree.
  const grouped = new Map(); // questionId → { textValue?, optionIds: [] }
  for (const ans of data.answers) {
    const question = questionMap.get(ans.questionId);
    if (!question || question.isArchived) {
      throw AppError.badRequest('INVALID_QUESTION', `Soal tidak dikenal: ${ans.questionId}`);
    }

    if (ans.optionId) {
      const opt = optionMap.get(ans.optionId);
      if (!opt || !opt.isActive || opt.questionId !== ans.questionId) {
        throw AppError.badRequest('INVALID_OPTION', `Opsi tidak dikenal: ${ans.optionId}`);
      }
      if (question.type === 'TEXT') {
        throw AppError.badRequest('INVALID_ANSWER', 'Soal teks tidak menerima opsi jawaban.');
      }
    }

    if (ans.textValue !== undefined && ans.textValue !== null && question.type !== 'TEXT') {
      throw AppError.badRequest('INVALID_ANSWER', 'Hanya soal teks yang menerima jawaban teks.');
    }

    const entry = grouped.get(ans.questionId) ?? { textValue: null, optionIds: [] };
    if (ans.optionId) entry.optionIds.push(ans.optionId);
    if (ans.textValue) entry.textValue = ans.textValue;
    grouped.set(ans.questionId, entry);
  }

  // Required questions must be present in the submission.
  for (const question of questionMap.values()) {
    if (!question.isRequired) continue;
    const entry = grouped.get(question.id);
    const answered = entry && (entry.optionIds.length > 0 || entry.textValue !== null);
    if (!answered) {
      throw AppError.badRequest('MISSING_ANSWER', `Soal wajib belum dijawab: ${question.code}`);
    }
  }

  // Stable ordering → identical answers produce an identical fingerprint.
  const orderedIds = [...grouped.keys()].sort();
  const fingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify(
        orderedIds.map((qid) => {
          const entry = grouped.get(qid);
          return [qid, [...entry.optionIds].sort().join(','), entry.textValue ?? ''].join('|');
        }),
      ),
    )
    .digest('hex'); // 64-char hex (column is varchar(191)); not personal data

  const existing = await prisma.response.findFirst({
    where: {
      periodId: data.periodId,
      fingerprintHash: fingerprint,
      submittedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
    select: { id: true, submissionRef: true, submittedAt: true },
  });
  if (existing) {
    return { accepted: true, duplicate: true, submissionRef: existing.submissionRef };
  }

  // Opaque reference number (no sequential info, no PII): SKM-<base64url(random)>
  const submissionRef = `SKM-${Buffer.from(crypto.randomBytes(12)).toString('base64url')}`;

  // One row per question (schema: unique(responseId, questionId)).
  // Multi-choice keeps every selected option id verbatim in rawValue (JSON array);
  // scoring is resolved later by the calculation engine (Phase 7).
  const answerRows = orderedIds.map((questionId) => {
    const question = questionMap.get(questionId);
    const entry = grouped.get(questionId);
    const isMulti = question.type === 'MULTI_CHOICE';

    return {
      questionId,
      answerOptionId: !isMulti && entry.optionIds.length === 1 ? entry.optionIds[0] : null,
      rawValue:
        entry.textValue ?? (isMulti ? JSON.stringify(entry.optionIds) : (entry.optionIds[0] ?? '')),
      textValue: entry.textValue,
      score: null, // resolved by calculation engine (Phase 7)
      direction: question.direction,
    };
  });

  const response = await prisma.response.create({
    data: {
      periodId: data.periodId,
      questionnaireVersionId: period.questionnaireVersionId,
      submissionRef,
      fingerprintHash: fingerprint,
      source: 'WEB',
      submittedAt: new Date(),
      answers: {
        create: answerRows,
      },
    },
    select: {
      id: true,
      submissionRef: true,
      submittedAt: true,
      periodId: true,
    },
  });

  await logAudit({
    action: AUDIT.RESPONSE_SUBMIT,
    userId: null,
    entityType: 'Response',
    entityId: response.id,
    metadata: { periodId: data.periodId, source: 'WEB', duplicate: false },
    request,
  });

  return { accepted: true, duplicate: false, submissionRef: response.submissionRef };
}
