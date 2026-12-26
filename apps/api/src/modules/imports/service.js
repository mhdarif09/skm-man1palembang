import ExcelJS from 'exceljs';
import { createHash, randomBytes } from 'node:crypto';
import { prisma, withTransaction } from '../../database/prisma.js';
import { AppError } from '../../utils/errors.js';
import { logAudit, AUDIT } from '../../utils/audit.js';
import { importBatchListQuery } from './schemas.js';

/**
 * Excel import service (Phase 8).
 *
 * Flow:
 *  - preview: parse workbook → detect sheet → map headers to questions → row validation (no writes)
 *  - commit:  parse + validate again, then transactionally create ImportBatch + Responses
 *  - rollback: remove a batch's responses, mark ROLLED_BACK
 *  - list:    import batch history
 *
 * Privacy rules (ERD): responses carry only opaque submissionRef + verbatim answers,
 * no personal data — same guarantees apply to imported rows.
 */

const TS_COL_RE = /timestamp|waktu|tanggal|submitted|date/i;
const FEEDBACK_RE = /saran|masukan|catatan|komentar|feedback|deskripsi|penjelasan|note/i;

/** Normalize free text for code generation / header-to-question matching. */
export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function cellValueToString(v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.filter((x) => x !== null && x !== undefined).join(', ');
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'number') return String(v);
  return String(v).trim();
}

// ── Workbook parsing ───────────────────────────────────────────────────────

/** Detect the "main" sheet: most data rows, preferring sheets with a header + data. */
function detectSheet(workbook) {
  let best = null;
  for (const ws of workbook.worksheets) {
    if (ws.rowCount === 0) continue;
    let headerCount = 0;
    ws.getRow(1).eachCell({ includeEmptyCells: true }, (cell) => {
      if (cell && cell.value != null && String(cell.value).trim() !== '') headerCount += 1;
    });
    const score = headerCount > 0 ? ws.rowCount : 0;
    if (score > (best?.score ?? 0)) best = { sheet: ws, score };
  }
  return best?.sheet ?? null;
}

/** Extract headers (verbatim + normalized) from the sheet's first row. */
function extractHeaders(ws) {
  const headers = [];
  ws.getRow(1).eachCell({ includeEmptyCells: true }, (cell, col) => {
    const verbatim = cell?.value == null ? '' : String(cell.value).trim();
    const normalized = normalizeText(verbatim);
    if (!verbatim) return;
    headers.push({ index: col, header: verbatim, normalized });
  });
  const tsIndex = headers.findIndex((h) => TS_COL_RE.test(h.normalized));
  return { headers, tsIndex };
}

/** Extract non-empty rows after the header row. */
function extractRows(ws) {
  const { headers } = extractHeaders(ws);
  const rows = [];
  for (let n = 2; n <= ws.rowCount; n += 1) {
    const row = ws.getRow(n);
    const hasValue = headers.some((h) => {
      const v = cellValueToString(row.getCell(h.index)?.value ?? '');
      return v !== '';
    });
    if (!hasValue) continue;
    rows.push({
      rowNumber: n,
      values: headers.map((h) => cellValueToString(row.getCell(h.index)?.value ?? '')),
    });
  }
  return { headers, rows };
}

/**
 * Parse workbook into: { file, sheets, selectedSheet, headers, rows }
 * where rows = [{ rowNumber, submittedAt, answers: [{header, value}] }]
 * and `tsIndex` lives on the parsed result via submittedAt column.
 */
async function parseWorkbook(buffer, filename) {
  let wb;
  try {
    wb = await new ExcelJS.Workbook().xlsx.load(buffer);
  } catch {
    throw AppError.badRequest('IMPORT_INVALID_FILE', 'File Excel tidak dapat dibaca');
  }

  const sheet = detectSheet(wb);
  if (!sheet) throw AppError.badRequest('IMPORT_NO_SHEET', 'File Excel tidak memiliki data');

  const { headers, rows } = extractRows(sheet);
  const tsIndex = headers.findIndex((h) => TS_COL_RE.test(h.normalized));

  const parsedRows = rows.map((r) => {
    const errors = [];
    let submittedAt = null;
    const answers = [];
    headers.forEach((h, i) => {
      const value = r.values[i] ?? '';
      if (i === tsIndex) {
        if (!value) {
          errors.push({ rowNumber: r.rowNumber, header: h.header, message: 'Kolom waktu kosong.' });
        } else {
          const d = new Date(value);
          if (Number.isNaN(d.getTime())) {
            errors.push({
              rowNumber: r.rowNumber,
              header: h.header,
              message: 'Waktu tidak dapat diparsing.',
            });
          } else {
            submittedAt = d;
          }
        }
      } else if (value) {
        answers.push({ index: h.index, header: h.header, value });
      }
    });
    return { rowNumber: r.rowNumber, submittedAt, answers, errors };
  });

  if (tsIndex === -1 && parsedRows.length > 0) {
    for (const row of parsedRows) {
      row.errors.push({
        rowNumber: row.rowNumber,
        header: '(waktu)',
        message: 'Kolom waktu (Timestamp) tidak ditemukan di file.',
      });
    }
  }

  return {
    file: {
      name: filename,
      size: buffer.length,
      sha256: sha256(buffer),
      title: wb.title || null,
    },
    sheets: wb.worksheets.map((ws) => ({ name: ws.name, rowCount: ws.rowCount })),
    selectedSheet: sheet.name,
    headers,
    tsIndex,
    rows: parsedRows,
  };
}

// ── Question mapping ───────────────────────────────────────────────────────

async function loadVersionWithQuestions(versionId) {
  const version = await prisma.questionnaireVersion.findUnique({
    where: { id: versionId },
    include: {
      questionnaire: { select: { id: true, code: true, name: true } },
      elements: {
        orderBy: { sortOrder: 'asc' },
        include: {
          questions: {
            orderBy: { sortOrder: 'asc' },
            include: { answerOptions: { orderBy: { sortOrder: 'asc' } } },
          },
        },
      },
    },
  });
  if (!version) throw AppError.notFound('Versi kuesioner tidak ditemukan');
  return version;
}

function buildQuestionMap(version) {
  const map = new Map();
  for (const el of version.elements) {
    for (const q of el.questions) {
      const key = normalizeText(q.label);
      if (key && !map.has(key)) map.set(key, q);
    }
  }
  return map;
}

function buildOptionMap(question) {
  const map = new Map();
  for (const o of question.answerOptions ?? []) {
    const key = normalizeText(o.label);
    if (key && !map.has(key)) map.set(key, o);
  }
  return map;
}

function inferType(header, isTimestamp, isFeedback) {
  if (isTimestamp) return 'TEXT';
  if (isFeedback) return 'TEXT';
  return FEEDBACK_RE.test(normalizeText(header)) ? 'TEXT' : 'SINGLE_CHOICE';
}

/** Questions available for manual column mapping in the admin UI. */
function listAvailableQuestions(version) {
  return version.elements.flatMap((el) =>
    el.questions
      .filter((q) => !q.isArchived)
      .map((q) => ({
        id: q.id,
        code: q.code,
        label: q.label,
        type: q.type,
        element: { code: el.code, name: el.name },
      })),
  );
}

/** Load columns with their matched question (may be null when version is PUBLISHED). */
async function mapColumnsToQuestions({
  version,
  headers,
  tsIndex,
  parsedRows = [],
  createForDraft = false,
  mappings = {},
}) {
  const questionMap = buildQuestionMap(version);
  const questionById = new Map();
  for (const el of version.elements) {
    for (const q of el.questions) questionById.set(q.id, q);
  }

  const mapped = headers.map((h, i) => {
    const isTimestamp = i === tsIndex;
    let question = null;
    let matchedBy = null;

    // Explicit admin mapping always wins (e.g. a wording tweak between workbook exports
    // or an intentional override of an auto-matched column).
    const mappedId = isTimestamp ? undefined : (mappings?.[h.normalized] ?? mappings?.[h.header]);
    if (mappedId) {
      const target = questionById.get(mappedId);
      if (!target) {
        throw AppError.badRequest(
          'IMPORT_MAPPING_INVALID',
          `Pemetaan kolom "${h.header}" menunjuk soal yang tidak ada pada versi kuesioner ini.`,
        );
      }
      question = target;
      matchedBy = 'mapping';
    } else if (!isTimestamp) {
      question = questionMap.get(h.normalized) ?? null;
      matchedBy = question ? 'label' : null;
    }

    return {
      header: h.header,
      normalized: h.normalized,
      index: h.index,
      isTimestamp,
      question,
      matchedBy,
    };
  });

  if (!createForDraft) return mapped;

  // DRAFT versions may need new questions derived from unmatched headers.
  const creatable = mapped.filter((m) => !m.isTimestamp && !m.question);
  if (creatable.length === 0) return mapped;
  if (version.status !== 'DRAFT') {
    // Immutable published version: unmatched columns can't create questions.
    return mapped.map((m) => ({ ...m, question: m.question, creatable: false }));
  }

  const element =
    version.elements[0] ??
    (await prisma.questionnaireElement.create({
      data: { questionnaireVersionId: version.id, code: 'IMPORT', name: 'Dari Impor Excel' },
    }));

  for (const m of creatable) {
    let code = null;
    for (let n = 1; code === null; n += 1) {
      code = await prisma.question
        .findFirst({ where: { questionnaireElementId: element.id, code: `Q${n}` } })
        .then((q) => (q ? null : `Q${n}`));
    }
    const type = inferType(m.header, m.isTimestamp, false);
    const optionLabels = type === 'SINGLE_CHOICE' ? inferOptionsFromRows(parsedRows, m.index) : [];
    const optionData = defaultOptionScores(optionLabels);
    const question = await prisma.question.create({
      data: {
        questionnaireElementId: element.id,
        code,
        label: m.header,
        type,
        direction: 'POSITIVE',
        isRequired: true,
        ...(optionData.length > 0
          ? {
              answerOptions: {
                create: optionData.map((o, idx) => ({
                  label: o.label,
                  score: o.score,
                  sortOrder: idx,
                })),
              },
            }
          : {}),
      },
      include: { answerOptions: { orderBy: { sortOrder: 'asc' } } },
    });
    m.question = question;
    m.created = true;
  }
  return mapped;
}

/** Collect distinct answer values for a column, in order of first appearance. */
function inferOptionsFromRows(parsedRows, columnIndex) {
  const seen = new Set();
  const values = [];
  for (const row of parsedRows) {
    const ans = row.answers.find((a) => a.index === columnIndex);
    if (!ans) continue;
    for (const part of ans.value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)) {
      const key = normalizeText(part);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      values.push(part);
    }
  }
  return values;
}

/** Default ordinal scores for common satisfaction labels; otherwise N..1 by first appearance. Not official IKM — admin may adjust. */
function defaultOptionScores(labels) {
  const rank = (label) => {
    const n = normalizeText(label);
    if (/sangat tidak|tidak puas|tidak baik|tidak setuju/.test(n)) return 1;
    if (/kurang/.test(n)) return 2;
    if (/cukup/.test(n)) return 3;
    if (/^puas$|^baik$|^setuju$/.test(n)) return 3;
    if (/sangat puas|sangat baik|sangat setuju/.test(n)) return 4;
    return null;
  };
  const known = labels.map(rank);
  const allKnown = known.every((v) => v !== null);
  if (allKnown) {
    // Compress to consecutive integers preserving order (e.g. 4,3,1 -> 3,2,1).
    const unique = [...new Set(known)].sort((a, b) => a - b);
    const remap = new Map(unique.map((v, i) => [v, i + 1]));
    return labels.map((label, i) => ({ label, score: remap.get(known[i]) }));
  }
  return labels.map((label, i) => ({ label, score: labels.length - i }));
}

/** Fingerprint a row's answers (same scheme as public submission dedupe). */
function rowFingerprint(answers) {
  const ordered = answers
    .map((a) => [a.questionId, (a.optionIds ?? []).sort().join(','), a.textValue ?? ''])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return createHash('sha256').update(JSON.stringify(ordered)).digest('hex');
}

/**
 * Turn parsed rows into per-row answer rows against the mapped questions.
 * Matched columns link to questions; unmatched (PUBLISHED version) columns are skipped.
 */
function buildRowAnswers(parsedRows, columns) {
  const byIndex = new Map(columns.map((c) => [c.index, c]));
  return parsedRows.map((row) => {
    const answers = [];
    const skipped = [];
    for (const ans of row.answers) {
      const column = byIndex.get(ans.index);
      const question = column?.question;
      if (!question) {
        skipped.push(ans.header);
        continue;
      }
      if (question.type === 'TEXT') {
        answers.push({
          questionId: question.id,
          answerOptionId: null,
          rawValue: ans.value,
          textValue: ans.value,
          score: null,
          direction: question.direction,
          optionIds: [],
        });
        continue;
      }
      const optionMap = buildOptionMap(question);
      const selectedOptions = ans.value
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
        .map((v) => optionMap.get(normalizeText(v)))
        .filter(Boolean);
      const optionIds = selectedOptions.map((o) => o.id);
      let score = null;
      if (selectedOptions.length > 0) {
        const raw =
          selectedOptions.reduce((sum, o) => sum + (o.score ?? 0), 0) / selectedOptions.length;
        if (question.direction === 'NEGATIVE') {
          const scores = (question.answerOptions ?? []).map((o) => o.score);
          const min = Math.min(...scores);
          const max = Math.max(...scores);
          score = Math.round((max + min - raw) * 100) / 100;
        } else {
          score = Math.round(raw * 100) / 100;
        }
      }
      answers.push({
        questionId: question.id,
        answerOptionId:
          question.type === 'SINGLE_CHOICE' && optionIds.length === 1 ? optionIds[0] : null,
        rawValue: ans.value,
        textValue: null,
        score,
        direction: question.direction,
        optionIds,
      });
    }
    return {
      rowNumber: row.rowNumber,
      submittedAt: row.submittedAt,
      answers,
      skipped,
      errors: row.errors,
    };
  });
}

async function bootstrapFromWorkbook(parsed, userId) {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const baseCode = `IMP-${stamp}`;
  let qCode = baseCode;
  for (let n = 1; await prisma.questionnaire.findUnique({ where: { code: qCode } }); n += 1) {
    qCode = `${baseCode}-${n}`;
  }

  const title =
    parsed.file?.title || parsed.file?.name?.replace(/\.xlsx?$/i, '') || 'Kuesioner Impor Excel';

  const questionnaire = await prisma.questionnaire.create({
    data: { code: qCode, name: title.slice(0, 191) },
  });
  const version = await prisma.questionnaireVersion.create({
    data: { questionnaireId: questionnaire.id, version: 1, status: 'DRAFT' },
  });
  const element = await prisma.questionnaireElement.create({
    data: {
      questionnaireVersionId: version.id,
      code: 'U1',
      name: 'Unsur Layanan',
      sortOrder: 0,
    },
  });

  const headers = parsed.headers;
  const tsIndex = parsed.tsIndex;
  let qNum = 0;
  for (let i = 0; i < headers.length; i += 1) {
    if (i === tsIndex) continue;
    const h = headers[i];
    qNum += 1;
    const type = inferType(h.header, false, FEEDBACK_RE.test(h.normalized));
    const optionLabels = type === 'SINGLE_CHOICE' ? inferOptionsFromRows(parsed.rows, h.index) : [];
    const optionData = defaultOptionScores(optionLabels);
    await prisma.question.create({
      data: {
        questionnaireElementId: element.id,
        code: `Q${qNum}`,
        label: h.header,
        type,
        direction: 'POSITIVE',
        isRequired: type !== 'TEXT',
        sortOrder: qNum - 1,
        ...(optionData.length > 0
          ? {
              answerOptions: {
                create: optionData.map((o, idx) => ({
                  label: o.label,
                  score: o.score,
                  sortOrder: idx,
                })),
              },
            }
          : {}),
      },
    });
  }

  await prisma.questionnaireVersion.update({
    where: { id: version.id },
    data: { status: 'PUBLISHED', publishedAt: new Date(), publishedById: userId ?? null },
  });

  const dates = parsed.rows
    .map((r) => r.submittedAt)
    .filter((d) => d instanceof Date && !Number.isNaN(d.getTime()));
  const minDate = dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : new Date();
  const maxDate = dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : new Date();
  const startsAt = new Date(minDate.getTime() - 24 * 3600 * 1000);
  const endsAt = new Date(maxDate.getTime() + 24 * 3600 * 1000);

  let pCode = `PERIODE-${stamp}`;
  for (let n = 1; await prisma.surveyPeriod.findUnique({ where: { code: pCode } }); n += 1) {
    pCode = `PERIODE-${stamp}-${n}`;
  }
  const period = await prisma.surveyPeriod.create({
    data: {
      code: pCode,
      name: `Periode ${title.slice(0, 160)}`,
      status: 'ACTIVE',
      startsAt,
      endsAt,
      questionnaireVersionId: version.id,
      activatedAt: new Date(),
    },
  });

  return { questionnaire, version, period };
}

// ── Preview / commit ───────────────────────────────────────────────────────

export async function previewImport(file) {
  const buf = Buffer.isBuffer(file.buffer) ? file.buffer : await file.toBuffer();
  const parsed = await parseWorkbook(buf, file.filename);

  const period = await prisma.surveyPeriod.findFirst({
    where: { status: 'ACTIVE' },
    select: { id: true, code: true, name: true, questionnaireVersionId: true },
  });
  const version = period ? await loadVersionWithQuestions(period.questionnaireVersionId) : null;

  let columns;
  let bootstrap = false;
  let availableQuestions = [];
  if (version) {
    columns = await mapColumnsToQuestions({
      version,
      headers: parsed.headers,
      tsIndex: parsed.tsIndex,
      parsedRows: parsed.rows,
    });
    availableQuestions = listAvailableQuestions(version);
  } else {
    bootstrap = true;
    let qNum = 0;
    columns = parsed.headers.map((h, i) => {
      const isTimestamp = i === parsed.tsIndex;
      if (isTimestamp) {
        return {
          header: h.header,
          normalized: h.normalized,
          index: h.index,
          isTimestamp: true,
          question: null,
        };
      }
      qNum += 1;
      const type = inferType(h.header, false, FEEDBACK_RE.test(h.normalized));
      const optionLabels =
        type === 'SINGLE_CHOICE' ? inferOptionsFromRows(parsed.rows, h.index) : [];
      return {
        header: h.header,
        normalized: h.normalized,
        index: h.index,
        isTimestamp: false,
        willCreate: true,
        matchedBy: 'created',
        question: {
          id: null,
          code: `Q${qNum}`,
          label: h.header,
          type,
          direction: 'POSITIVE',
          answerOptions: defaultOptionScores(optionLabels).map((o, idx) => ({
            id: null,
            label: o.label,
            score: o.score,
            sortOrder: idx,
          })),
        },
      };
    });
  }

  const rows = buildRowAnswers(parsed.rows, columns);
  const invalidRows = rows.filter((r) => r.errors.length > 0).length;

  return {
    file: parsed.file,
    sheets: parsed.sheets,
    selectedSheet: parsed.selectedSheet,
    headers: parsed.headers,
    period,
    version: version ? { id: version.id, version: version.version, status: version.status } : null,
    bootstrap,
    mappedQuestions: columns,
    availableQuestions,
    rows,
    rowTotal: rows.length,
    validRows: rows.length - invalidRows,
    invalidRows,
  };
}

export async function commitImport(
  { file, periodId, bootstrap = false, mappings = {} },
  userId,
  request,
) {
  if (mappings === null || typeof mappings !== 'object' || Array.isArray(mappings)) {
    throw AppError.badRequest('IMPORT_MAPPING_INVALID', 'Format pemetaan kolom tidak valid.');
  }
  const buf = Buffer.isBuffer(file.buffer) ? file.buffer : await file.toBuffer();
  const parsed = await parseWorkbook(buf, file.filename);

  let period = periodId
    ? await prisma.surveyPeriod.findUnique({ where: { id: periodId } })
    : await prisma.surveyPeriod.findFirst({ where: { status: 'ACTIVE' } });

  let bootstrapped = null;
  if (!period) {
    if (!bootstrap) {
      throw AppError.badRequest(
        'PERIOD_REQUIRED',
        'Tidak ada periode survei aktif. Aktifkan bootstrap untuk membuat kuesioner, periode, dan soal otomatis dari file Excel.',
      );
    }
    bootstrapped = await bootstrapFromWorkbook(parsed, userId);
    period = bootstrapped.period;
  }
  if (period.status !== 'ACTIVE') {
    throw AppError.badRequest('PERIOD_NOT_ACTIVE', 'Periode survei tidak aktif');
  }

  const version = await loadVersionWithQuestions(period.questionnaireVersionId);
  const columns = await mapColumnsToQuestions({
    version,
    headers: parsed.headers,
    tsIndex: parsed.tsIndex,
    parsedRows: parsed.rows,
    createForDraft: !bootstrapped,
    mappings: bootstrapped ? {} : mappings,
  });
  const rows = buildRowAnswers(parsed.rows, columns);

  // Pre-fetch existing fingerprints in one query instead of probing per row;
  // 130+ rows would otherwise issue 130+ round-trips inside the transaction.
  const validRows = rows.filter(
    (row) => row.errors.length === 0 && row.submittedAt && row.answers.length > 0,
  );
  const fingerprints = [...new Set(validRows.map((row) => rowFingerprint(row.answers)))];
  const existingRows =
    fingerprints.length > 0
      ? await prisma.response.findMany({
          where: { periodId: period.id, fingerprintHash: { in: fingerprints } },
          select: { fingerprintHash: true, submittedAt: true },
        })
      : [];
  const seen = new Set(
    existingRows.map((row) => `${row.fingerprintHash}|${row.submittedAt.getTime()}`),
  );

  const result = await withTransaction(async (tx) => {
    const batch = await tx.importBatch.create({
      data: {
        filename: parsed.file.name,
        fileHash: parsed.file.sha256,
        sheetName: parsed.selectedSheet,
        sourceLabel: parsed.file.title,
        status: 'COMMITTED',
        rowTotal: rows.length,
        report: {
          file: parsed.file,
          sheets: parsed.sheets,
          selectedSheet: parsed.selectedSheet,
          headers: parsed.headers,
          mappedQuestions: columns.map((c) => ({
            header: c.header,
            questionId: c.question?.id ?? null,
            matchedBy: c.matchedBy ?? null,
            created: c.created === true || c.willCreate === true,
          })),
          periodId: period.id,
          bootstrapped: !!bootstrapped,
          importedRows: rows.length,
        },
        performedById: userId,
      },
    });

    let importedCount = 0;
    let skippedDuplicate = 0;
    let rejectedCount = 0;
    for (const row of rows) {
      if (row.errors.length > 0) {
        rejectedCount += 1;
        continue;
      }
      if (!row.submittedAt || row.answers.length === 0) {
        rejectedCount += 1;
        continue;
      }

      const fingerprint = rowFingerprint(row.answers);
      const dedupeKey = `${fingerprint}|${row.submittedAt.getTime()}`;
      if (seen.has(dedupeKey)) {
        skippedDuplicate += 1;
        continue;
      }
      seen.add(dedupeKey);

      const submissionRef = `SKM-${Buffer.from(randomBytes(12)).toString('base64url')}`;
      const response = await tx.response.create({
        data: {
          periodId: period.id,
          questionnaireVersionId: period.questionnaireVersionId,
          submissionRef,
          fingerprintHash: fingerprint,
          source: 'IMPORT',
          submittedAt: row.submittedAt,
          importBatchId: batch.id,
        },
        select: { id: true },
      });
      await tx.responseAnswer.createMany({
        data: row.answers.map((a) => ({
          responseId: response.id,
          questionId: a.questionId,
          answerOptionId: a.answerOptionId,
          rawValue: String(a.rawValue ?? ''),
          textValue: a.textValue,
          score: a.score,
          direction: a.direction,
        })),
      });
      importedCount += 1;
    }

    return tx.importBatch.update({
      where: { id: batch.id },
      data: { importedCount, skippedDuplicate, rejectedCount },
      include: { performedBy: { select: { id: true, username: true, fullName: true } } },
    });
  }, { timeout: 30_000, maxWait: 10_000 });

  await logAudit({
    action: AUDIT.IMPORT_COMMIT,
    userId,
    entityType: 'ImportBatch',
    entityId: result.id,
    metadata: {
      filename: result.filename,
      periodId: period.id,
      rowTotal: result.rowTotal,
      importedCount: result.importedCount,
      skippedDuplicate: result.skippedDuplicate,
      bootstrapped: !!bootstrapped,
    },
    request,
  });

  return {
    ...result,
    bootstrapped: bootstrapped
      ? {
          questionnaireId: bootstrapped.questionnaire.id,
          versionId: bootstrapped.version.id,
          periodId: bootstrapped.period.id,
          periodCode: bootstrapped.period.code,
        }
      : null,
  };
}

export async function rollbackImport(id, userId, request) {
  const batch = await prisma.importBatch.findUnique({ where: { id } });
  if (!batch) throw AppError.notFound('Impor tidak ditemukan');
  if (batch.status === 'ROLLED_BACK') {
    throw AppError.conflict('IMPORT_ROLLED_BACK', 'Impor sudah di-rollback');
  }

  const result = await withTransaction(async (tx) => {
    await tx.responseAnswer.deleteMany({ where: { response: { importBatchId: id } } });
    await tx.response.deleteMany({ where: { importBatchId: id } });
    return tx.importBatch.update({ where: { id }, data: { status: 'ROLLED_BACK' } });
  });

  await logAudit({
    action: AUDIT.IMPORT_ROLLBACK,
    userId,
    entityType: 'ImportBatch',
    entityId: id,
    metadata: { filename: result.filename, importedCount: result.importedCount },
    request,
  });

  return result;
}

export async function listImportBatches(query) {
  const q = importBatchListQuery.parse(query);
  const where = {};
  if (q.status) where.status = q.status;

  const [total, rows] = await Promise.all([
    prisma.importBatch.count({ where }),
    prisma.importBatch.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  return {
    data: rows.map((b) => ({
      id: b.id,
      filename: b.filename,
      fileHash: b.fileHash,
      sheetName: b.sheetName,
      sourceLabel: b.sourceLabel,
      status: b.status,
      rowTotal: b.rowTotal,
      importedCount: b.importedCount,
      skippedDuplicate: b.skippedDuplicate,
      rejectedCount: b.rejectedCount,
      performedBy: b.performedBy
        ? {
            id: b.performedBy.id,
            username: b.performedBy.username,
            fullName: b.performedBy.fullName,
          }
        : null,
      committedAt: b.committedAt,
      createdAt: b.createdAt,
    })),
    meta: {
      page: q.page,
      pageSize: q.pageSize,
      total,
      totalPages: q.pageSize > 0 ? Math.ceil(total / q.pageSize) : 0,
    },
  };
}
