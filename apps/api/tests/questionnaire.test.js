import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { prisma } from '../src/database/prisma.js';
import argon2 from 'argon2';

/**
 * Phase 5: questionnaire and survey engine.
 * Questionnaire CRUD, versioning (draft → publish freeze), elements/questions/options,
 * public active survey + submission.
 */

let app;
let adminRole;
let supervisorRole;

const PW = 'Phase5Test12345!';

const created = {
  questionnaires: [],
  versions: [],
  elements: [],
  questions: [],
  options: [],
  responses: [],
};

function cookieHeader(session, csrf) {
  return [`skm_session=${session.value}`, `skm_csrf=${csrf.value}`].join('; ');
}

async function asAdmin(method, url, { session, csrf, payload, headers = {} } = {}) {
  const cookie = cookieHeader(session, csrf);
  return app.inject({
    method,
    url,
    ...(payload !== undefined ? { payload } : {}),
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(csrf ? { 'x-csrf-token': csrf.value } : {}),
      ...headers,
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
  return {
    res,
    session: getCookie('skm_session'),
    csrf: getCookie('skm_csrf'),
    body: res.json(),
  };
}

beforeAll(async () => {
  app = await buildApp();

  adminRole = await prisma.role.upsert({
    where: { name: 'ADMIN' },
    update: {},
    create: { name: 'ADMIN', description: 'Akses penuh' },
  });
  supervisorRole = await prisma.role.upsert({
    where: { name: 'SUPERVISOR' },
    update: {},
    create: { name: 'SUPERVISOR', description: 'Baca penuh' },
  });

  await Promise.all([
    prisma.user.create({
      data: {
        roleId: adminRole.id,
        username: 'p5_admin',
        fullName: 'P5 Admin',
        passwordHash: await argon2.hash(PW, { type: argon2.argon2id }),
      },
    }),
    prisma.user.create({
      data: {
        roleId: supervisorRole.id,
        username: 'p5_supervisor',
        fullName: 'P5 Supervisor',
        passwordHash: await argon2.hash(PW, { type: argon2.argon2id }),
      },
    }),
  ]);
});

afterAll(async () => {
  await prisma.responseAnswer.deleteMany({
    where: { response: { submissionRef: { startsWith: 'P5TEST-' } } },
  });
  await prisma.response.deleteMany({ where: { submissionRef: { startsWith: 'P5TEST-' } } });
  await prisma.answerOption.deleteMany({ where: { id: { in: created.options } } });
  await prisma.question.deleteMany({ where: { id: { in: created.questions } } });
  await prisma.questionnaireElement.deleteMany({ where: { id: { in: created.elements } } });
  await prisma.questionnaireVersion.deleteMany({ where: { id: { in: created.versions } } });
  await prisma.questionnaire.deleteMany({ where: { id: { in: created.questionnaires } } });
  await prisma.user.deleteMany({ where: { username: { in: ['p5_admin', 'p5_supervisor'] } } });
  await app.close();
});

describe('questionnaire instruments', () => {
  let session, csrf;

  beforeAll(async () => {
    const r = await login('p5_admin', PW);
    session = r.session;
    csrf = r.csrf;
  });

  it('creates a questionnaire with a DRAFT v1 version', async () => {
    const res = await asAdmin('POST', '/api/v1/admin/questionnaires', {
      session,
      csrf,
      payload: {
        code: 'P5TEST-2026',
        name: 'Kuesioner Uji Coba',
        description: 'Deskripsi uji fase 5',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.questionnaire.code).toBe('P5TEST-2026');
    expect(res.json().data.version.version).toBe(1);
    expect(res.json().data.version.status).toBe('DRAFT');
    created.questionnaires.push(res.json().data.questionnaire.id);
    created.versions.push(res.json().data.version.id);
  });

  it('rejects duplicate questionnaire code', async () => {
    const res = await asAdmin('POST', '/api/v1/admin/questionnaires', {
      session,
      csrf,
      payload: {
        code: 'P5TEST-2026',
        name: 'Duplikat',
      },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('CODE_TAKEN');
  });

  it('lists questionnaires with the latest version', async () => {
    const res = await asAdmin('GET', '/api/v1/admin/questionnaires', { session, csrf });
    expect(res.statusCode).toBe(200);
    expect(res.json().meta).toMatchObject({ page: 1, pageSize: 20 });
    expect(res.json().data.some((q) => q.code === 'P5TEST-2026')).toBe(true);
    expect(res.body).not.toContain('passwordHash');
  });
});

describe('versions and tree', () => {
  let session, csrf;
  let qId, vId;

  beforeAll(async () => {
    const r = await login('p5_admin', PW);
    session = r.session;
    csrf = r.csrf;

    // Create a fresh questionnaire for version tests.
    const createRes = await asAdmin('POST', '/api/v1/admin/questionnaires', {
      session,
      csrf,
      payload: { code: 'P5TEST-VER', name: 'Versi Test' },
    });
    qId = createRes.json().data.questionnaire.id;
    vId = createRes.json().data.version.id;
    created.questionnaires.push(qId);
    created.versions.push(vId);
  });

  it('refuses a second DRAFT while one exists', async () => {
    const res = await asAdmin('POST', `/api/v1/admin/questionnaires/${qId}/versions`, {
      session,
      csrf,
      payload: { notes: 'draft dua' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('DRAFT_EXISTS');
  });

  it('gets the full version tree', async () => {
    const res = await asAdmin('GET', `/api/v1/admin/questionnaire-versions/${vId}`, {
      session,
      csrf,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.version).toBe(1);
    expect(res.json().data.status).toBe('DRAFT');
    expect(Array.isArray(res.json().data.elements)).toBe(true);
  });

  it('publishes a DRAFT only after adding element+question+option (gate)', async () => {
    // Publish with no elements → 400
    const empty = await asAdmin('POST', `/api/v1/admin/questionnaire-versions/${vId}/publish`, {
      session,
      csrf,
      payload: {},
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.code).toBe('VERSION_EMPTY');

    // Add element
    const el = await asAdmin('POST', `/api/v1/admin/questionnaire-versions/${vId}/elements`, {
      session,
      csrf,
      payload: { code: 'E1', name: 'Elemen Satu', sortOrder: 1, weight: 1 },
    });
    expect(el.statusCode).toBe(201);
    created.elements.push(el.json().data.id);
    const elId = el.json().data.id;

    // Add question
    const q = await asAdmin(
      'POST',
      `/api/v1/admin/questionnaire-versions/${vId}/elements/${elId}/questions`,
      {
        session,
        csrf,
        payload: {
          code: 'Q1',
          label: 'Apakah Anda puas dengan layanan?',
          type: 'SINGLE_CHOICE',
          direction: 'POSITIVE',
          isRequired: true,
          sortOrder: 1,
        },
      },
    );
    expect(q.statusCode).toBe(201);
    created.questions.push(q.json().data.id);
    const qId2 = q.json().data.id;

    // Add option
    const opt = await asAdmin('POST', `/api/v1/admin/questions/${qId2}/options`, {
      session,
      csrf,
      payload: { label: 'Sangat Puas', score: 4, sortOrder: 1 },
    });
    expect(opt.statusCode).toBe(201);
    created.options.push(opt.json().data.id);

    // Now publish → 200
    const pub = await asAdmin('POST', `/api/v1/admin/questionnaire-versions/${vId}/publish`, {
      session,
      csrf,
      payload: {},
    });
    expect(pub.statusCode).toBe(200);
    expect(pub.json().data.status).toBe('PUBLISHED');
    expect(pub.json().data.publishedAt).toBeTruthy();
    created.versions.push(vId); // re-track
  });

  it('rejects edits to a PUBLISHED version', async () => {
    const res = await asAdmin('PATCH', `/api/v1/admin/questionnaire-versions/${vId}`, {
      session,
      csrf,
      payload: { notes: 'coba ubah' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
  });

  it('supervisor can read versions but not publish', async () => {
    const r = await login('p5_supervisor', PW);
    const s = r.session;
    const c = r.csrf;

    const read = await asAdmin('GET', `/api/v1/admin/questionnaire-versions/${vId}`, {
      session: s,
      csrf: c,
    });
    expect(read.statusCode).toBe(200);

    const pub = await asAdmin('POST', `/api/v1/admin/questionnaire-versions/${vId}/publish`, {
      session: s,
      csrf: c,
      payload: {},
    });
    expect(pub.statusCode).toBe(403);
  });
});

describe('questions and options (DRAFT)', () => {
  // Uses the published version above; create a second draft for mutation tests.
  let session, csrf;
  let qId, vId, elId, qId2;

  beforeAll(async () => {
    const r = await login('p5_admin', PW);
    session = r.session;
    csrf = r.csrf;

    const createRes = await asAdmin('POST', '/api/v1/admin/questionnaires', {
      session,
      csrf,
      payload: { code: 'P5TEST-MUT', name: 'Mutation Test' },
    });
    qId = createRes.json().data.questionnaire.id;
    vId = createRes.json().data.version.id;
    created.questionnaires.push(qId);
    created.versions.push(vId);

    const el = await asAdmin('POST', `/api/v1/admin/questionnaire-versions/${vId}/elements`, {
      session,
      csrf,
      payload: { code: 'EM', name: 'Elemen Mutasi', sortOrder: 1 },
    });
    elId = el.json().data.id;
    created.elements.push(elId);

    const qu = await asAdmin(
      'POST',
      `/api/v1/admin/questionnaire-versions/${vId}/elements/${elId}/questions`,
      {
        session,
        csrf,
        payload: {
          code: 'QM',
          label: 'Soal mutasi',
          type: 'SCALE',
          direction: 'NEGATIVE',
          isRequired: true,
          sortOrder: 1,
        },
      },
    );
    qId2 = qu.json().data.id;
    created.questions.push(qId2);
  });

  it('edits a question on DRAFT', async () => {
    const res = await asAdmin('PATCH', `/api/v1/admin/questions/${qId2}`, {
      session,
      csrf,
      payload: { label: 'Soal mutasi (diubah)', direction: 'POSITIVE' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.label).toBe('Soal mutasi (diubah)');
    expect(res.json().data.direction).toBe('POSITIVE');
  });

  it('archives a question on DRAFT', async () => {
    const res = await asAdmin('POST', `/api/v1/admin/questions/${qId2}/archive`, {
      session,
      csrf,
      payload: { isArchived: true },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.isArchived).toBe(true);

    // Un-archive
    const back = await asAdmin('POST', `/api/v1/admin/questions/${qId2}/archive`, {
      session,
      csrf,
      payload: { isArchived: false },
    });
    expect(back.statusCode).toBe(200);
    expect(back.json().data.isArchived).toBe(false);
  });

  it('adds an answer option', async () => {
    const res = await asAdmin('POST', `/api/v1/admin/questions/${qId2}/options`, {
      session,
      csrf,
      payload: { label: 'Sangat setuju', score: 5, sortOrder: 1 },
    });
    expect(res.statusCode).toBe(201);
    created.options.push(res.json().data.id);
  });

  it('rejects duplicate option label on same question', async () => {
    const res = await asAdmin('POST', `/api/v1/admin/questions/${qId2}/options`, {
      session,
      csrf,
      payload: { label: 'Sangat setuju', score: 5 },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('OPTION_LABEL_TAKEN');
  });
});

describe('public active survey', () => {
  it('returns 404 when no ACTIVE period', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/surveys/active' });
    expect(res.statusCode).toBe(404);
  });
});

describe('public submission', () => {
  it('rejects submission when no active period', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/surveys/responses',
      payload: { periodId: 'dummy', answers: [] },
    });
    expect(res.statusCode).toBe(400);
  });
});
