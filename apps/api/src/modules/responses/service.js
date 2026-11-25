import ExcelJS from 'exceljs';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../utils/errors.js';
import { logAudit, AUDIT } from '../../utils/audit.js';
import { listResponsesQuery, exportResponsesQuery } from './schemas.js';

/**
 * Admin response access — listing, detail, export.
 * Responses never carry PII: only an opaque reference, timestamps, source,
 * and verbatim answer values.
 */

function buildWhere(query) {
  const where = {};
  if (query.periodId) where.periodId = query.periodId;
  if (query.source) where.source = query.source;
  if (query.from || query.to) {
    where.submittedAt = {};
    if (query.from) where.submittedAt.gte = new Date(query.from);
    if (query.to) where.submittedAt.lte = new Date(query.to);
  }
  return where;
}

export async function listResponses(rawQuery) {
  const q = listResponsesQuery.parse(rawQuery);
  const where = buildWhere(q);

  const [total, rows] = await Promise.all([
    prisma.response.count({ where }),
    prisma.response.findMany({
      where,
      select: {
        id: true,
        submissionRef: true,
        source: true,
        submittedAt: true,
        createdAt: true,
        importBatchId: true,
        period: { select: { id: true, code: true, name: true } },
        questionnaireVersion: { select: { id: true, version: true } },
        _count: { select: { answers: true } },
      },
      orderBy: { submittedAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  return {
    data: rows.map((r) => ({
      id: r.id,
      submissionRef: r.submissionRef,
      source: r.source,
      submittedAt: r.submittedAt,
      createdAt: r.createdAt,
      importBatchId: r.importBatchId,
      period: r.period,
      questionnaireVersion: r.questionnaireVersion,
      answerCount: r._count.answers,
    })),
    meta: {
      page: q.page,
      pageSize: q.pageSize,
      total,
      totalPages: q.pageSize > 0 ? Math.ceil(total / q.pageSize) : 0,
    },
  };
}

/** Resolve one answer to a human-readable label (falls back to the raw value). */
function displayValue(answer) {
  if (answer.textValue !== null && answer.textValue !== undefined) return answer.textValue;
  if (answer.answerOption) return answer.answerOption.label;
  if (answer.rawValue && answer.rawValue.startsWith('[')) {
    // Multi-choice: rawValue is a JSON array of option ids — caller resolves labels.
    return answer.rawValue;
  }
  return answer.rawValue;
}

async function getResponseDetail(id) {
  const response = await prisma.response.findUnique({
    where: { id },
    include: {
      period: { select: { id: true, code: true, name: true } },
      questionnaireVersion: { select: { id: true, version: true } },
      answers: {
        orderBy: { createdAt: 'asc' },
        include: {
          question: {
            select: {
              id: true,
              code: true,
              label: true,
              type: true,
              direction: true,
              isRequired: true,
              element: { select: { code: true, name: true, sortOrder: true } },
            },
          },
          answerOption: { select: { id: true, label: true, score: true } },
        },
      },
    },
  });
  if (!response) throw AppError.notFound('Respons tidak ditemukan');

  // Resolve multi-choice rawValue (JSON option-id array) into labels.
  const optionLabelCache = new Map();
  const answers = await Promise.all(
    response.answers.map(async (a) => {
      let multiLabels = null;
      if (a.question.type === 'MULTI_CHOICE' && a.rawValue?.startsWith('[') && !a.answerOption) {
        let ids;
        try {
          ids = JSON.parse(a.rawValue);
          if (!Array.isArray(ids)) ids = [];
        } catch {
          ids = [];
        }
        multiLabels = await Promise.all(
          ids.map(async (oid) => {
            if (!optionLabelCache.has(oid)) {
              const opt = await prisma.answerOption
                .findUnique({ where: { id: oid }, select: { label: true } })
                .catch(() => null);
              optionLabelCache.set(oid, opt?.label ?? oid);
            }
            return optionLabelCache.get(oid);
          }),
        );
      }

      return {
        id: a.id,
        question: a.question,
        rawValue: a.rawValue,
        textValue: a.textValue,
        score: a.score,
        direction: a.direction,
        answerOption: a.answerOption,
        displayValue: multiLabels ? multiLabels.join(', ') : displayValue(a),
      };
    }),
  );

  return {
    id: response.id,
    submissionRef: response.submissionRef,
    source: response.source,
    submittedAt: response.submittedAt,
    createdAt: response.createdAt,
    importBatchId: response.importBatchId,
    period: response.period,
    questionnaireVersion: response.questionnaireVersion,
    answers,
  };
}

export { getResponseDetail };

// ── Export ──────────────────────────────────────────────────────────────────

function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function buildExportRows(where) {
  const responses = await prisma.response.findMany({
    where,
    include: {
      period: { select: { id: true, code: true, name: true } },
      answers: {
        include: {
          question: { select: { id: true, code: true, label: true, type: true, sortOrder: true } },
          answerOption: { select: { label: true } },
        },
      },
    },
    orderBy: { submittedAt: 'asc' },
  });

  if (responses.length === 0) {
    throw AppError.notFound('Tidak ada respons untuk filter yang dipilih');
  }

  // Column set = union of answered questions, ordered by question code for stability.
  const questionCols = new Map(); // questionId → { code, label }
  for (const r of responses) {
    for (const a of r.answers) {
      if (!questionCols.has(a.questionId)) {
        questionCols.set(a.questionId, { code: a.question.code, label: a.question.label });
      }
    }
  }
  const columns = [...questionCols.entries()].sort((a, b) => a[1].code.localeCompare(b[1].code));

  // Resolve multi-choice rawValues (JSON option-id arrays) into labels.
  const multiOptionIds = new Set();
  for (const r of responses) {
    for (const a of r.answers) {
      if (a.question.type === 'MULTI_CHOICE' && !a.answerOption && a.rawValue?.startsWith('[')) {
        try {
          for (const oid of JSON.parse(a.rawValue)) multiOptionIds.add(oid);
        } catch {
          /* keep raw below */
        }
      }
    }
  }
  const optionLabels = new Map();
  if (multiOptionIds.size > 0) {
    const opts = await prisma.answerOption.findMany({
      where: { id: { in: [...multiOptionIds] } },
      select: { id: true, label: true },
    });
    for (const o of opts) optionLabels.set(o.id, o.label);
  }

  const metaHeaders = ['Referensi', 'Periode', 'Sumber', 'Waktu Kirim (UTC)'];
  const dataRows = responses.map((r) => {
    const byQuestion = new Map(r.answers.map((a) => [a.questionId, a]));
    const cells = columns.map(([qid]) => {
      const a = byQuestion.get(qid);
      if (!a) return '';
      if (a.textValue) return a.textValue;
      if (a.answerOption) return a.answerOption.label;
      if (a.question.type === 'MULTI_CHOICE' && a.rawValue?.startsWith('[')) {
        try {
          const ids = JSON.parse(a.rawValue);
          return ids.map((oid) => optionLabels.get(oid) ?? oid).join(', ');
        } catch {
          return a.rawValue;
        }
      }
      return a.rawValue;
    });
    return [r.submissionRef, r.period.code, r.source, r.submittedAt.toISOString(), ...cells];
  });

  return {
    responses,
    headers: [...metaHeaders, ...columns.map(([, c]) => `${c.code} — ${c.label}`)],
    dataRows,
  };
}

export async function exportResponses(rawQuery, userId, request) {
  const q = exportResponsesQuery.parse(rawQuery);
  const where = buildWhere(q);

  const { headers, dataRows } = await buildExportRows(where);

  let buffer;
  let contentType;
  let filename;

  if (q.format === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Respons');
    ws.addRow(headers);
    ws.getRow(1).font = { bold: true };
    ws.columns = headers.map((h, i) => ({
      width: i < 4 ? 24 : Math.min(60, Math.max(14, h.length + 2)),
    }));
    for (const row of dataRows) ws.addRow(row);

    buffer = await wb.xlsx.writeBuffer();
    contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    filename = `respons-${new Date().toISOString().slice(0, 10)}.xlsx`;
  } else {
    const lines = [headers.map(csvEscape).join(',')];
    for (const row of dataRows) lines.push(row.map(csvEscape).join(','));
    buffer = Buffer.from(`\ufeff${lines.join('\r\n')}`, 'utf8'); // BOM for Excel
    contentType = 'text/csv; charset=utf-8';
    filename = `respons-${new Date().toISOString().slice(0, 10)}.csv`;
  }

  await logAudit({
    action: AUDIT.EXPORT,
    userId,
    entityType: 'Response',
    entityId: null,
    metadata: {
      format: q.format,
      rowCount: dataRows.length,
      periodId: q.periodId ?? null,
      source: q.source ?? null,
    },
    request,
  });

  return { buffer, contentType, filename, rowCount: dataRows.length };
}
