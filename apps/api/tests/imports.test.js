import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildApp } from '../src/app.js';
import { prisma } from '../src/database/prisma.js';
import argon2 from 'argon2';

/**
 * Phase 8: Excel import — preview (dry-run) + commit (transactional) + rollback,
 * against the real workbook in the repo root.
 */

let app;
let adminRole;
let viewerRole;

const PW = 'Phase8Test12345!';
const XL_PATH = path.resolve(
  __dirname,
  '..',
  '..',
  '..',
  'SKM MAN 1 PALEMBANG 2026 (Jawaban).xlsx',
);

const state = {
  adminSession: null,
  adminCsrf: null,
  viewerSession: null,
  viewerCsrf: null,
  questionnaires: [],
  versions: [],
  elements: [],
  questions: [],
  options: [],
  periodId: null,
  batches: [],
  responses: [],
};

function cookieHeader(session, csrf) {
  return [`skm_session=${session.value}`, `skm_csrf=${csrf.value}`].join('; ');
}

async function asAdmin(method, url, { payload, headers = {}, withCsrf = true } = {}) {
  return app.inject({
    method,
    url,
    ...(payload !== undefined ? { payload } : {}),
    headers: {
      cookie: cookieHeader(state.adminSession, state.adminCsrf),
      ...(withCsrf && state.adminCsrf ? { 'x-csrf-token': state.adminCsrf.value } : {}),
      ...headers,
    },
  });
}

async function asViewer(method, url, { payload } = {}) {
  return app.inject({
    method,
    url,
    ...(payload !== undefined ? { payload } : {}),
    headers: {
      cookie: cookieHeader(state.viewerSession, state.viewerCsrf),
      'x-csrf-token': state.viewerCsrf.value,
    },
  });
}

async function login(username, password) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { username, password },
  });
  const getCookie = (name) => (res.cookies ?? []).find((c) => c.name === name);
  return { session: getCookie('skm_session'), csrf: getCookie('skm_csrf') };
}

/** Build a multipart/form-data body containing fields + a single file. */
function multipart(file, fields = {}) {
  const boundary = `skm-import-${crypto.randomUUID()}`;
  const fieldParts = Object.entries(fields).map(([name, value]) =>
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
    ),
  );
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([...fieldParts, head, file.buffer, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

const TEST_FILENAME = 'P8-SKM MAN 1 PALEMBANG 2026 (Jawaban).xlsx';

async function importRequest(url, fields = {}) {
  const file = { name: TEST_FILENAME, buffer: await readFile(XL_PATH) };
  const { payload, headers } = multipart(file, fields);
  return asAdmin('POST', url, { payload, headers });
}

beforeAll(async () => {
  app = await buildApp();

  // Idempotent cleanup of leftovers from any interrupted run.
  await prisma.responseAnswer.deleteMany({
    where: { response: { period: { code: { startsWith: 'P8-' } } } },
  });
  await prisma.response.deleteMany({ where: { period: { code: { startsWith: 'P8-' } } } });
  await prisma.importBatch.deleteMany({
    where: { filename: { startsWith: 'P8-' } },
  });
  const staleVersions = await prisma.questionnaireVersion.findMany({
    where: { questionnaire: { code: { startsWith: 'P8TEST-' } } },
    select: { id: true },
  });
  for (const v of staleVersions) {
    await prisma.answerOption.deleteMany({
      where: { question: { element: { questionnaireVersionId: v.id } } },
    });
    await prisma.question.deleteMany({ where: { element: { questionnaireVersionId: v.id } } });
    await prisma.questionnaireElement.deleteMany({ where: { questionnaireVersionId: v.id } });
  }
  await prisma.questionnaireVersion.deleteMany({
    where: { questionnaire: { code: { startsWith: 'P8TEST-' } } },
  });
  await prisma.questionnaire.deleteMany({ where: { code: { startsWith: 'P8TEST-' } } });
  await prisma.surveyPeriod.deleteMany({ where: { code: { startsWith: 'P8-' } } });
  await prisma.user.deleteMany({ where: { username: { in: ['p8_admin', 'p8_viewer'] } } });

  adminRole = await prisma.role.upsert({
    where: { name: 'ADMIN' },
    update: {},
    create: { name: 'ADMIN', description: 'Akses penuh' },
  });
  viewerRole = await prisma.role.upsert({
    where: { name: 'VIEWER' },
    update: {},
    create: { name: 'VIEWER', description: 'Baca terbatas' },
  });

  await Promise.all([
    prisma.user.create({
      data: {
        roleId: adminRole.id,
        username: 'p8_admin',
        fullName: 'P8 Admin',
        passwordHash: await argon2.hash(PW, { type: argon2.argon2id }),
      },
    }),
    prisma.user.create({
      data: {
        roleId: viewerRole.id,
        username: 'p8_viewer',
        fullName: 'P8 Viewer',
        passwordHash: await argon2.hash(PW, { type: argon2.argon2id }),
      },
    }),
  ]);

  state.adminSession = (await login('p8_admin', PW)).session;
  state.adminCsrf = (await login('p8_admin', PW)).csrf;
  state.viewerSession = (await login('p8_viewer', PW)).session;
  state.viewerCsrf = (await login('p8_viewer', PW)).csrf;

  // ── Setup questionnaire structure with labels matching the workbook headers ──
  const q = (
    await asAdmin('POST', '/api/v1/admin/questionnaires', {
      payload: {
        code: 'P8TEST-2026',
        name: 'Kuesioner Uji Impor',
        description: 'Struktur untuk pengujian import Excel',
      },
    })
  ).json().data.questionnaire;
  state.questionnaires.push(q.id);
  state.versions.push(
    (await asAdmin('GET', `/api/v1/admin/questionnaires/${q.id}/versions`)).json().data[0].id,
  );

  const versionId = state.versions[0];
  const el = (
    await asAdmin('POST', `/api/v1/admin/questionnaire-versions/${versionId}/elements`, {
      payload: { code: 'PTSP', name: 'PTSP Man 1 Palembang', sortOrder: 0 },
    })
  ).json().data;
  state.elements.push(el.id);

  const q1 = (
    await asAdmin(
      'POST',
      `/api/v1/admin/questionnaire-versions/${versionId}/elements/${el.id}/questions`,
      {
        payload: {
          code: 'Q1',
          label: 'Apakah Bapak/ibu Puas Terhadap Layanan PTSP Man 1 Palembang ?',
          type: 'SINGLE_CHOICE',
        },
      },
    )
  ).json().data;
  state.questions.push(q1.id);
  for (const [label, score] of [
    ['Sangat Puas', 4],
    ['Puas', 3],
    ['Tidak Puas', 0],
  ]) {
    const opt = (
      await asAdmin('POST', `/api/v1/admin/questions/${q1.id}/options`, {
        payload: { label, score },
      })
    ).json().data;
    state.options.push(opt.id);
  }

  const q2 = (
    await asAdmin(
      'POST',
      `/api/v1/admin/questionnaire-versions/${versionId}/elements/${el.id}/questions`,
      {
        payload: { code: 'Q2', label: 'Saran dan masukan', type: 'TEXT' },
      },
    )
  ).json().data;
  state.questions.push(q2.id);

  // Extra TEXT question NOT present in the workbook — used to test manual header mapping.
  const q3 = (
    await asAdmin(
      'POST',
      `/api/v1/admin/questionnaire-versions/${versionId}/elements/${el.id}/questions`,
      {
        payload: { code: 'Q3', label: 'Catatan tambahan', type: 'TEXT' },
      },
    )
  ).json().data;
  state.questions.push(q3.id);

  // Publish the version (period is activated later, once the auth/validation
  // cases have asserted the PERIOD_REQUIRED behavior).
  await asAdmin('POST', `/api/v1/admin/questionnaire-versions/${versionId}/publish`, {
    payload: {},
  });
});

afterAll(async () => {
  if (state.periodId) {
    await prisma.responseAnswer.deleteMany({ where: { response: { periodId: state.periodId } } });
    await prisma.response.deleteMany({ where: { periodId: state.periodId } });
  }
  for (const b of state.batches) {
    await prisma.responseAnswer.deleteMany({ where: { response: { importBatchId: b } } });
    await prisma.response.deleteMany({ where: { importBatchId: b } });
    await prisma.importBatch.delete({ where: { id: b } });
  }
  if (state.periodId) await prisma.surveyPeriod.delete({ where: { id: state.periodId } });
  await prisma.answerOption.deleteMany({ where: { id: { in: state.options } } });
  await prisma.question.deleteMany({ where: { id: { in: state.questions } } });
  await prisma.questionnaireElement.deleteMany({ where: { id: { in: state.elements } } });
  await prisma.questionnaireVersion.deleteMany({ where: { id: { in: state.versions } } });
  await prisma.questionnaire.deleteMany({ where: { id: { in: state.questionnaires } } });
  await prisma.user.deleteMany({ where: { username: { in: ['p8_admin', 'p8_viewer'] } } });
  await app.close();
});

describe('import — auth & validation', () => {
  it('rejects unauthenticated preview', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/admin/imports/preview' });
    expect(res.statusCode).toBe(401);
  });

  it('preview without an active period returns null period', async () => {
    const res = await importRequest('/api/v1/admin/imports/preview');
    expect(res.statusCode).toBe(200);
    expect(res.json().data.period).toBeNull();
  });

  it('commit rejects without an active period (PERIOD_REQUIRED)', async () => {
    const res = await importRequest('/api/v1/admin/imports/commit');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('PERIOD_REQUIRED');
  });

  it('preview requires ADMIN/SUPERVISOR (403 for VIEWER)', async () => {
    const res = await asViewer('POST', '/api/v1/admin/imports/preview');
    expect(res.statusCode).toBe(403);
  });

  it('preview rejects a missing file (400)', async () => {
    const res = await asAdmin('POST', '/api/v1/admin/imports/preview', { payload: {} });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('IMPORT_FILE_REQUIRED');
  });

  it('preview rejects a corrupt Excel file (400 IMPORT_INVALID_FILE)', async () => {
    const boundary = `skm-import-${crypto.randomUUID()}`;
    const payload = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="fake.xlsx"\r\nContent-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\nnot really an excel file\r\n--${boundary}--\r\n`,
    );
    const res = await asAdmin('POST', '/api/v1/admin/imports/preview', {
      payload,
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toMatch(/^IMPORT_/);
  });
});

describe('import — preview (dry run)', () => {
  it('activates the survey period for import', async () => {
    const created = (
      await asAdmin('POST', '/api/v1/admin/periods', {
        payload: {
          code: 'P8-2026',
          name: 'Periode Impor P8',
          startsAt: '2026-01-01T00:00:00',
          endsAt: '2026-12-31T23:59:59',
          questionnaireVersionId: state.versions[0],
        },
      })
    ).json().data;
    state.periodId = created.id;
    const res = await asAdmin('POST', `/api/v1/admin/periods/${created.id}/activate`);
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('ACTIVE');
  });

  it('detects the main sheet and maps headers to questions', async () => {
    const res = await importRequest('/api/v1/admin/imports/preview');
    expect(res.statusCode).toBe(200);
    const preview = res.json().data;

    expect(preview.file.name).toBe(TEST_FILENAME);
    expect(preview.file.size).toBeGreaterThan(0);
    expect(preview.sheets.length).toBeGreaterThanOrEqual(1);
    expect(preview.selectedSheet).toBeTruthy();
    expect(preview.period?.id).toBe(state.periodId);
    expect(preview.version?.status).toBe('PUBLISHED');

    // Headers include the timestamp + the two questions we created in setup.
    expect(preview.headers.some((h) => h.normalized === 'timestamp')).toBe(true);
    expect(preview.mappedQuestions.some((m) => m.question?.id === state.questions[0])).toBe(true);
    expect(preview.mappedQuestions.some((m) => m.question?.id === state.questions[1])).toBe(true);
    expect(preview.availableQuestions.some((q) => q.id === state.questions[2])).toBe(true);

    // Rows parsed; valid rows counted; the created questions are matched, others skipped.
    expect(preview.rows.length).toBeGreaterThan(0);
    expect(preview.validRows).toBe(preview.rows.length - preview.invalidRows);
    expect(preview.rows[0].answers.some((a) => a.questionId)).toBe(true);
  });

  it('does not write anything during preview (no responses created)', async () => {
    const count = await prisma.response.count({ where: { periodId: state.periodId } });
    const batches = await prisma.importBatch.count({
      where: { filename: { startsWith: 'P8-' } },
    });
    expect(count).toBe(0);
    expect(batches).toBe(0);
  });
});

describe('import — commit + rollback', () => {
  it('commits the workbook transactionally', async () => {
    const res = await importRequest('/api/v1/admin/imports/commit');
    expect(res.statusCode).toBe(200);
    const batch = res.json().data;
    expect(batch.status).toBe('COMMITTED');
    expect(batch.rowTotal).toBeGreaterThan(0);
    expect(batch.importedCount).toBeGreaterThan(0);
    expect(batch.filename).toBe(TEST_FILENAME);

    state.batches.push(batch.id);

    // Responses now exist, tagged IMPORT + linked to the batch.
    const stored = await prisma.response.findMany({
      where: { importBatchId: batch.id },
      select: { source: true, importBatchId: true, submittedAt: true },
    });
    expect(stored.length).toBeGreaterThan(0);
    for (const row of stored) {
      expect(row.source).toBe('IMPORT');
      expect(row.importBatchId).toBe(batch.id);
    }
    expect(stored[0].submittedAt).toBeTruthy();
  });

  it('records the batch with counts + report', async () => {
    const batch = await prisma.importBatch.findUnique({
      where: { id: state.batches[0] },
      select: { importedCount: true, fileHash: true, sheetName: true, report: true },
    });
    expect(batch.importedCount).toBeGreaterThan(0);
    expect(batch.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(batch.sheetName).toBeTruthy();
  });

  it('skips duplicates when the same file is committed again', async () => {
    const res = await importRequest('/api/v1/admin/imports/commit');
    expect(res.statusCode).toBe(200);
    const batch = res.json().data;
    expect(batch.skippedDuplicate).toBeGreaterThan(0);
    state.batches.push(batch.id);
  });

  it('lists import batches', async () => {
    const res = await asAdmin('GET', '/api/v1/admin/imports?page=1&pageSize=10');
    expect(res.statusCode).toBe(200);
    const { data, meta } = res.json();
    expect(data.length).toBeGreaterThan(0);
    expect(meta.total).toBeGreaterThan(0);
    expect(data[0].status).toBeTruthy();
  });

  it('rolls a batch back and removes its responses', async () => {
    const batchId = state.batches[0];
    const before = await prisma.response.count({ where: { importBatchId: batchId } });
    expect(before).toBeGreaterThan(0);
    const res = await asAdmin('POST', `/api/v1/admin/imports/${batchId}/rollback`);
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('ROLLED_BACK');
    const after = await prisma.response.count({ where: { importBatchId: batchId } });
    expect(after).toBe(0);
  });

  it('returns 404 for rollback of unknown batch', async () => {
    const res = await asAdmin('POST', '/api/v1/admin/imports/nope/rollback');
    expect(res.statusCode).toBe(404);
  });
});

describe('import — manual column mapping', () => {
  const q3Header = 'Apakah Pelayanan PTSP Man 1 Palembang Berbelit-Belit ?';
  const q3Normalized = 'apakah pelayanan ptsp man 1 palembang berbelit belit';

  it('rejects a mapping that points to a question outside the version (400)', async () => {
    const res = await importRequest('/api/v1/admin/imports/commit', {
      mappings: JSON.stringify({ [q3Normalized]: 'question-does-not-exist' }),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('IMPORT_MAPPING_INVALID');
  });

  it('rejects malformed mappings JSON (400)', async () => {
    const res = await importRequest('/api/v1/admin/imports/commit', { mappings: '{not-json' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('IMPORT_MAPPING_INVALID');
  });

  it('commits with an explicit header→question mapping and stores the answers', async () => {
    const res = await importRequest('/api/v1/admin/imports/commit', {
      mappings: JSON.stringify({ [q3Normalized]: state.questions[2] }),
    });
    expect(res.statusCode).toBe(200);
    const batch = res.json().data;
    expect(batch.importedCount).toBeGreaterThan(0);
    state.batches.push(batch.id);

    const mappedAnswers = await prisma.responseAnswer.count({
      where: {
        questionId: state.questions[2],
        response: { importBatchId: batch.id },
      },
    });
    expect(mappedAnswers).toBe(batch.importedCount);

    const stored = await prisma.importBatch.findUnique({
      where: { id: batch.id },
      select: { report: true },
    });
    const reportEntry = stored.report.mappedQuestions.find((m) => m.header === q3Header);
    expect(reportEntry).toMatchObject({
      questionId: state.questions[2],
      matchedBy: 'mapping',
    });
  });

  it('dedupes a repeated commit with the same mapping', async () => {
    const res = await importRequest('/api/v1/admin/imports/commit', {
      mappings: JSON.stringify({ [q3Normalized]: state.questions[2] }),
    });
    expect(res.statusCode).toBe(200);
    const batch = res.json().data;
    expect(batch.importedCount).toBe(0);
    expect(batch.skippedDuplicate).toBeGreaterThan(0);
    state.batches.push(batch.id);
  });
});
