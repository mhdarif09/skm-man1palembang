import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { prisma } from '../src/database/prisma.js';
import argon2 from 'argon2';

/**
 * Phase 6: survey periods, public submission (dedupe/honeypot/validation),
 * and admin response listing / detail / export.
 */

let app;
let adminRole;
let viewerRole;

const PW = 'Phase6Test12345!';

const state = {
  adminSession: null,
  adminCsrf: null,
  viewerSession: null,
  viewerCsrf: null,
  questionnaireId: null,
  versionId: null,
  elementId: null,
  singleQ: null, // required SINGLE_CHOICE
  multiQ: null, // MULTI_CHOICE
  textQ: null, // optional TEXT
  singleOptions: [],
  multiOptions: [],
  periodId: null,
  secondPeriodId: null,
  draftVersionId: null, // version that stays DRAFT
  submissionRef: null,
  responseId: null,
};

function cookieHeader(session, csrf) {
  return [`skm_session=${session.value}`, `skm_csrf=${csrf.value}`].join('; ');
}

async function as(session, csrf, method, url, payload) {
  return app.inject({
    method,
    url,
    ...(payload !== undefined ? { payload } : {}),
    headers: {
      cookie: cookieHeader(session, csrf),
      'x-csrf-token': csrf.value,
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

beforeAll(async () => {
  app = await buildApp();

  // Idempotent: remove leftovers from any interrupted previous run.
  await prisma.auditLog.deleteMany({ where: { user: { username: { startsWith: 'p6_' } } } });
  await prisma.user.deleteMany({ where: { username: { startsWith: 'p6_' } } });
  await prisma.responseAnswer.deleteMany({
    where: { response: { period: { code: { startsWith: 'P6-' } } } },
  });
  await prisma.response.deleteMany({ where: { period: { code: { startsWith: 'P6-' } } } });
  await prisma.surveyPeriod.deleteMany({ where: { code: { startsWith: 'P6-' } } });
  const staleVersions = await prisma.questionnaireVersion.findMany({
    where: { questionnaire: { code: { startsWith: 'P6-' } } },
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
    where: { questionnaire: { code: { startsWith: 'P6-' } } },
  });
  await prisma.questionnaire.deleteMany({ where: { code: { startsWith: 'P6-' } } });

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
        username: 'p6_admin',
        fullName: 'P6 Admin',
        passwordHash: await argon2.hash(PW, { type: argon2.argon2id }),
      },
    }),
    prisma.user.create({
      data: {
        roleId: viewerRole.id,
        username: 'p6_viewer',
        fullName: 'P6 Viewer',
        passwordHash: await argon2.hash(PW, { type: argon2.argon2id }),
      },
    }),
  ]);

  const a = await login('p6_admin', PW);
  state.adminSession = a.session;
  state.adminCsrf = a.csrf;
  const v = await login('p6_viewer', PW);
  state.viewerSession = v.session;
  state.viewerCsrf = v.csrf;
});

afterAll(async () => {
  // Order respects FK constraints: answers → responses → options → questions →
  // elements → versions → questionnaires → periods → users.
  // Guarded: if setup failed midway, only clean what exists.
  await prisma.responseAnswer.deleteMany({
    where: { response: { period: { code: { startsWith: 'P6-' } } } },
  });
  await prisma.response.deleteMany({
    where: { period: { code: { startsWith: 'P6-' } } },
  });
  // RESPONSE_SUBMIT audit rows carry no user — clean by the known response id.
  if (state.responseId) {
    await prisma.auditLog.deleteMany({ where: { entityId: state.responseId } });
  }
  await prisma.surveyPeriod.deleteMany({ where: { code: { startsWith: 'P6-' } } });
  if (state.versionId) {
    await prisma.answerOption.deleteMany({
      where: { question: { element: { questionnaireVersionId: state.versionId } } },
    });
    await prisma.question.deleteMany({
      where: { element: { questionnaireVersionId: state.versionId } },
    });
    await prisma.questionnaireElement.deleteMany({
      where: { questionnaireVersionId: state.versionId },
    });
  }
  await prisma.questionnaireVersion.deleteMany({
    where: { questionnaire: { code: { startsWith: 'P6-' } } },
  });
  await prisma.questionnaire.deleteMany({ where: { code: { startsWith: 'P6-' } } });
  await prisma.auditLog.deleteMany({ where: { user: { username: { startsWith: 'p6_' } } } });
  await prisma.user.deleteMany({ where: { username: { startsWith: 'p6_' } } });
  await app.close();
});

// ── Fixture: questionnaire with published version ───────────────────────────

describe('phase 6 fixture setup', () => {
  it('creates and publishes a questionnaire with three questions', async () => {
    const { session, csrf } = { session: state.adminSession, csrf: state.adminCsrf };

    const createRes = await as(session, csrf, 'POST', '/api/v1/admin/questionnaires', {
      code: 'P6-SKM',
      name: 'Kuesioner Fase 6',
    });
    expect(createRes.statusCode).toBe(201);
    state.questionnaireId = createRes.json().data.questionnaire.id;
    state.versionId = createRes.json().data.version.id;

    const elRes = await as(
      session,
      csrf,
      'POST',
      `/api/v1/admin/questionnaire-versions/${state.versionId}/elements`,
      { code: 'LAYANAN', name: 'Layanan', sortOrder: 1 },
    );
    expect(elRes.statusCode).toBe(201);
    state.elementId = elRes.json().data.id;

    const singleRes = await as(
      session,
      csrf,
      'POST',
      `/api/v1/admin/questionnaire-versions/${state.versionId}/elements/${state.elementId}/questions`,
      {
        code: 'Q01',
        label: 'Apakah Anda puas dengan layanan?',
        type: 'SINGLE_CHOICE',
        direction: 'POSITIVE',
        isRequired: true,
        sortOrder: 1,
      },
    );
    expect(singleRes.statusCode).toBe(201);
    state.singleQ = singleRes.json().data.id;

    const multiRes = await as(
      session,
      csrf,
      'POST',
      `/api/v1/admin/questionnaire-versions/${state.versionId}/elements/${state.elementId}/questions`,
      {
        code: 'Q02',
        label: 'Aspek apa saja yang perlu diperbaiki?',
        type: 'MULTI_CHOICE',
        direction: 'POSITIVE',
        isRequired: false,
        sortOrder: 2,
      },
    );
    expect(multiRes.statusCode).toBe(201);
    state.multiQ = multiRes.json().data.id;

    const textRes = await as(
      session,
      csrf,
      'POST',
      `/api/v1/admin/questionnaire-versions/${state.versionId}/elements/${state.elementId}/questions`,
      {
        code: 'Q03',
        label: 'Saran tambahan?',
        type: 'TEXT',
        direction: 'POSITIVE',
        isRequired: false,
        sortOrder: 3,
      },
    );
    expect(textRes.statusCode).toBe(201);
    state.textQ = textRes.json().data.id;

    for (const [label, score] of [
      ['Sangat Puas', 4],
      ['Puas', 3],
      ['Tidak Puas', 1],
    ]) {
      const optRes = await as(
        session,
        csrf,
        'POST',
        `/api/v1/admin/questions/${state.singleQ}/options`,
        {
          label,
          score,
        },
      );
      expect(optRes.statusCode).toBe(201);
      state.singleOptions.push(optRes.json().data.id);
    }

    for (const label of ['Jam layanan', 'Sarana', 'Prosedur']) {
      const optRes = await as(
        session,
        csrf,
        'POST',
        `/api/v1/admin/questions/${state.multiQ}/options`,
        {
          label,
          score: 1,
        },
      );
      expect(optRes.statusCode).toBe(201);
      state.multiOptions.push(optRes.json().data.id);
    }

    const pubRes = await as(
      session,
      csrf,
      'POST',
      `/api/v1/admin/questionnaire-versions/${state.versionId}/publish`,
      {},
    );
    expect(pubRes.statusCode).toBe(200);

    // A second questionnaire left as DRAFT (for version-validation tests).
    const draftRes = await as(session, csrf, 'POST', '/api/v1/admin/questionnaires', {
      code: 'P6-DRAFT',
      name: 'Masih Draf',
    });
    expect(draftRes.statusCode).toBe(201);
    state.draftVersionId = draftRes.json().data.version.id;
  });
});

// ── Period lifecycle ────────────────────────────────────────────────────────

describe('survey period lifecycle', () => {
  it('rejects a period pointing at a DRAFT version', async () => {
    const res = await as(state.adminSession, state.adminCsrf, 'POST', '/api/v1/admin/periods', {
      code: 'P6-BAD',
      name: 'Periode Draf',
      startsAt: '2026-11-01T00:00:00.000Z',
      endsAt: '2026-12-31T23:59:59.000Z',
      questionnaireVersionId: state.draftVersionId,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VERSION_NOT_PUBLISHED');
  });

  it('creates a DRAFT period', async () => {
    const res = await as(state.adminSession, state.adminCsrf, 'POST', '/api/v1/admin/periods', {
      code: 'P6-2026',
      name: 'Periode Uji Fase 6',
      description: 'Dibuat oleh pengujian fase 6',
      startsAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      questionnaireVersionId: state.versionId,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.status).toBe('DRAFT');
    state.periodId = res.json().data.id;
  });

  it('rejects duplicate period code', async () => {
    const res = await as(state.adminSession, state.adminCsrf, 'POST', '/api/v1/admin/periods', {
      code: 'P6-2026',
      name: 'Duplikat',
      startsAt: '2026-11-01T00:00:00.000Z',
      endsAt: '2026-12-31T00:00:00.000Z',
      questionnaireVersionId: state.versionId,
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('CODE_TAKEN');
  });

  it('activates the period', async () => {
    const res = await as(
      state.adminSession,
      state.adminCsrf,
      'POST',
      `/api/v1/admin/periods/${state.periodId}/activate`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('ACTIVE');
    expect(res.json().data.activatedAt).toBeTruthy();
  });

  it('blocks a second ACTIVE period', async () => {
    const createRes = await as(
      state.adminSession,
      state.adminCsrf,
      'POST',
      '/api/v1/admin/periods',
      {
        code: 'P6-SECOND',
        name: 'Periode Kedua',
        startsAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
        questionnaireVersionId: state.versionId,
      },
    );
    expect(createRes.statusCode).toBe(201);
    state.secondPeriodId = createRes.json().data.id;

    const res = await as(
      state.adminSession,
      state.adminCsrf,
      'POST',
      `/api/v1/admin/periods/${state.secondPeriodId}/activate`,
    );
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('PERIOD_ACTIVE_EXISTS');
  });

  it('refuses edits to an ACTIVE period', async () => {
    const res = await as(
      state.adminSession,
      state.adminCsrf,
      'PATCH',
      `/api/v1/admin/periods/${state.periodId}`,
      { name: 'Diubah paksa' },
    );
    expect(res.statusCode).toBe(403);
  });

  it('lets a viewer read but not mutate periods', async () => {
    const read = await as(state.viewerSession, state.viewerCsrf, 'GET', '/api/v1/admin/periods');
    expect(read.statusCode).toBe(200);

    const mutate = await as(
      state.viewerSession,
      state.viewerCsrf,
      'POST',
      `/api/v1/admin/periods/${state.periodId}/close`,
    );
    expect(mutate.statusCode).toBe(403);
  });
});

// ── Public submission ───────────────────────────────────────────────────────

describe('public submission', () => {
  it('serves the active survey payload from the database', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/surveys/active' });
    expect(res.statusCode).toBe(200);
    const body = res.json().data;
    expect(body.period.id).toBe(state.periodId);
    expect(body.questionnaire.version).toBe(1);
    expect(body.questionnaire.elements).toHaveLength(1);
    expect(body.questionnaire.elements[0].questions.map((q) => q.code)).toEqual([
      'Q01',
      'Q02',
      'Q03',
    ]);
    // No user/account fields may leak into the public payload.
    expect(res.body).not.toContain('password');
    expect(res.body).not.toContain('username');
  });

  it('rejects an unknown option id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/surveys/responses',
      payload: {
        periodId: state.periodId,
        answers: [{ questionId: state.singleQ, optionId: 'cmwzz9x7x0001xt0ex1abcdef' }],
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_OPTION');
  });

  it('rejects a submission missing a required question', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/surveys/responses',
      payload: {
        periodId: state.periodId,
        answers: [{ questionId: state.textQ, textValue: 'hanya saran' }],
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('MISSING_ANSWER');
  });

  it('accepts a valid submission and returns an opaque reference', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/surveys/responses',
      payload: {
        periodId: state.periodId,
        answers: [
          { questionId: state.singleQ, optionId: state.singleOptions[0] },
          { questionId: state.multiQ, optionId: state.multiOptions[0] },
          { questionId: state.multiQ, optionId: state.multiOptions[1] },
          { questionId: state.textQ, textValue: 'Tolong tambah jam layanan sore.' },
        ],
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json().data;
    expect(body.duplicate).toBe(false);
    expect(body.submissionRef).toMatch(/^SKM-/);
    state.submissionRef = body.submissionRef;

    const stored = await prisma.response.findUnique({
      where: { submissionRef: state.submissionRef },
      include: { answers: true },
    });
    expect(stored).toBeTruthy();
    state.responseId = stored.id;

    // One row per question — multi-choice groups into a single verbatim row.
    expect(stored.answers).toHaveLength(3);
    const multiRow = stored.answers.find((a) => a.questionId === state.multiQ);
    expect(JSON.parse(multiRow.rawValue)).toHaveLength(2);
    expect(multiRow.answerOptionId).toBeNull();
    const textRow = stored.answers.find((a) => a.questionId === state.textQ);
    expect(textRow.textValue).toBe('Tolong tambah jam layanan sore.');
  });

  it('dedupes an identical submission (answer order independent) within 24h', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/surveys/responses',
      payload: {
        periodId: state.periodId,
        answers: [
          { questionId: state.textQ, textValue: 'Tolong tambah jam layanan sore.' },
          { questionId: state.multiQ, optionId: state.multiOptions[1] },
          { questionId: state.multiQ, optionId: state.multiOptions[0] },
          { questionId: state.singleQ, optionId: state.singleOptions[0] },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.duplicate).toBe(true);
    expect(res.json().data.submissionRef).toBe(state.submissionRef);

    const count = await prisma.response.count({ where: { periodId: state.periodId } });
    expect(count).toBe(1);
  });

  it('discards honeypot submissions without writing a row', async () => {
    const before = await prisma.response.count({ where: { periodId: state.periodId } });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/surveys/responses',
      payload: {
        periodId: state.periodId,
        honeypot: 'https://spam.example',
        answers: [{ questionId: state.singleQ, optionId: state.singleOptions[2] }],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.submissionRef).toMatch(/^SKM-/);
    const after = await prisma.response.count({ where: { periodId: state.periodId } });
    expect(after).toBe(before);
  });
});

// ── Response listing / detail / export ──────────────────────────────────────

describe('admin response access', () => {
  it('lists responses with pagination metadata', async () => {
    const res = await as(
      state.viewerSession,
      state.viewerCsrf,
      'GET',
      `/api/v1/admin/responses?pageSize=10&periodId=${state.periodId}`,
    );
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta).toMatchObject({ page: 1, pageSize: 10, total: 1 });
    expect(body.data[0].submissionRef).toBe(state.submissionRef);
    expect(body.data[0].answerCount).toBe(3);
    expect(body.data[0].period.code).toBe('P6-2026');
  });

  it('filters by period', async () => {
    const res = await as(
      state.viewerSession,
      state.viewerCsrf,
      'GET',
      `/api/v1/admin/responses?periodId=${state.periodId}`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().meta.total).toBe(1);

    const res2 = await as(
      state.viewerSession,
      state.viewerCsrf,
      'GET',
      `/api/v1/admin/responses?periodId=${state.secondPeriodId}`,
    );
    expect(res2.statusCode).toBe(200);
    expect(res2.json().meta.total).toBe(0);
  });

  it('returns a response detail with verbatim answers and labels', async () => {
    const res = await as(
      state.viewerSession,
      state.viewerCsrf,
      'GET',
      `/api/v1/admin/responses/${state.responseId}`,
    );
    expect(res.statusCode).toBe(200);
    const detail = res.json().data;
    expect(detail.submissionRef).toBe(state.submissionRef);
    expect(detail.answers).toHaveLength(3);

    const single = detail.answers.find((a) => a.question.code === 'Q01');
    expect(single.answerOption.label).toBe('Sangat Puas');
    expect(single.rawValue).toBe(single.answerOption.id); // raw value = selected option id

    const multi = detail.answers.find((a) => a.question.code === 'Q02');
    expect(multi.displayValue).toContain('Jam layanan');
    expect(multi.displayValue).toContain('Sarana');

    const text = detail.answers.find((a) => a.question.code === 'Q03');
    expect(text.displayValue).toBe('Tolong tambah jam layanan sore.');
    expect(text.rawValue).toBe('Tolong tambah jam layanan sore.');
  });

  it('exports CSV with question headers and one data row', async () => {
    const res = await as(
      state.adminSession,
      state.adminCsrf,
      'GET',
      `/api/v1/admin/responses/export?format=csv&periodId=${state.periodId}`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment; filename=');

    const text = res.body; // includes UTF-8 BOM
    const lines = text.replace(/^\uFEFF/, '').split('\r\n'); // strip UTF-8 BOM
    expect(lines.length).toBe(2); // header + 1 row
    expect(lines[0]).toContain('Referensi');
    expect(lines[0]).toContain('Q01 — Apakah Anda puas dengan layanan?');
    expect(lines[1]).toContain(state.submissionRef);
    expect(lines[1]).toContain('Sangat Puas');
    expect(lines[1]).toContain('Tolong tambah jam layanan sore.');
  });

  it('exports XLSX as a binary workbook', async () => {
    const res = await as(
      state.adminSession,
      state.adminCsrf,
      'GET',
      `/api/v1/admin/responses/export?format=xlsx&periodId=${state.periodId}`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    // XLSX is a ZIP container — starts with the PK magic bytes.
    expect(res.rawPayload.subarray(0, 2).toString('latin1')).toBe('PK');
    expect(res.rawPayload.length).toBeGreaterThan(100);
  });

  it('denies export to viewers but allows viewing', async () => {
    const denied = await as(
      state.viewerSession,
      state.viewerCsrf,
      'GET',
      '/api/v1/admin/responses/export?format=csv',
    );
    expect(denied.statusCode).toBe(403);
  });

  it('404s on an unknown response id', async () => {
    const res = await as(
      state.viewerSession,
      state.viewerCsrf,
      'GET',
      '/api/v1/admin/responses/does-not-exist',
    );
    expect(res.statusCode).toBe(404);
  });

  it('writes an EXPORT audit record', async () => {
    const byAdmin = await prisma.auditLog.findFirst({
      where: {
        action: 'EXPORT',
        user: { username: 'p6_admin' },
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(byAdmin).toBeTruthy();
    expect(byAdmin.metadata.format).toMatch(/csv|xlsx/);
    expect(byAdmin.metadata.rowCount).toBeGreaterThanOrEqual(1);
  });
});

// ── Closing the period ──────────────────────────────────────────────────────

describe('closing the period', () => {
  it('closes the ACTIVE period', async () => {
    const res = await as(
      state.adminSession,
      state.adminCsrf,
      'POST',
      `/api/v1/admin/periods/${state.periodId}/close`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('CLOSED');
    expect(res.json().data.closedAt).toBeTruthy();
  });

  it('public active survey returns 404 after closing', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/surveys/active' });
    expect(res.statusCode).toBe(404);
  });

  it('refuses reactivation of a CLOSED period', async () => {
    const res = await as(
      state.adminSession,
      state.adminCsrf,
      'POST',
      `/api/v1/admin/periods/${state.periodId}/activate`,
    );
    expect(res.statusCode).toBe(403);
  });
});
