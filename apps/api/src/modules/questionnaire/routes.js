import {
  listQuestionnaires,
  getQuestionnaire,
  createQuestionnaire,
  listVersions,
  createDraftVersion,
  getVersionTree,
  updateVersion,
  publishVersion,
  addElement,
  updateElement,
  addQuestion,
  updateQuestion,
  archiveQuestion,
  addAnswerOption,
  updateAnswerOption,
  getActiveSurvey,
  submitResponse,
} from './service.js';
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
import { ok } from '../../utils/response.js';
import { AppError } from '../../utils/errors.js';
import { requireAuth, requireRole } from '../auth/session.js';

/** Validate with Zod, convert to AppError on failure. */
function validate(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw AppError.badRequest('VALIDATION_ERROR', 'Data tidak valid', parsed.error.issues);
  }
  return parsed.data;
}

/** Fastify JSON Schema objects (plain objects, not Zod). */
const QS_PAGINATION = {
  type: 'object',
  properties: {
    page: { type: 'integer', minimum: 1, default: 1 },
    pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    search: { type: 'string', maxLength: 120 },
    status: { type: 'string', enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'] },
  },
  additionalProperties: false,
};

const BODY_CREATE_QUESTIONNAIRE = {
  type: 'object',
  required: ['code', 'name'],
  properties: {
    code: { type: 'string', minLength: 2, maxLength: 32 },
    name: { type: 'string', minLength: 3, maxLength: 120 },
    description: { type: 'string', maxLength: 1000 },
  },
  additionalProperties: false,
};

const BODY_VERSION = {
  type: 'object',
  properties: { notes: { type: 'string', maxLength: 1000 } },
  additionalProperties: false,
};

const BODY_ELEMENT = {
  type: 'object',
  required: ['code', 'name'],
  properties: {
    code: { type: 'string', minLength: 2, maxLength: 32 },
    name: { type: 'string', minLength: 3, maxLength: 120 },
    description: { type: 'string', maxLength: 500 },
    sortOrder: { type: 'integer', minimum: 0 },
    weight: { type: 'number', minimum: 0, maximum: 1000 },
    isOfficialIkMElement: { type: 'boolean' },
  },
  additionalProperties: false,
};

const BODY_QUESTION = {
  type: 'object',
  required: ['code', 'label', 'type'],
  properties: {
    code: { type: 'string', minLength: 2, maxLength: 32 },
    label: { type: 'string', minLength: 3, maxLength: 1000 },
    helpText: { type: 'string', maxLength: 500 },
    type: { type: 'string', enum: ['SINGLE_CHOICE', 'MULTI_CHOICE', 'TEXT', 'SCALE'] },
    direction: { type: 'string', enum: ['POSITIVE', 'NEGATIVE'] },
    isRequired: { type: 'boolean' },
    sortOrder: { type: 'integer', minimum: 0 },
  },
  additionalProperties: false,
};

const BODY_UPDATE_QUESTION = {
  type: 'object',
  properties: {
    code: { type: 'string', minLength: 2, maxLength: 32 },
    label: { type: 'string', minLength: 3, maxLength: 1000 },
    helpText: { type: 'string', maxLength: 500 },
    type: { type: 'string', enum: ['SINGLE_CHOICE', 'MULTI_CHOICE', 'TEXT', 'SCALE'] },
    direction: { type: 'string', enum: ['POSITIVE', 'NEGATIVE'] },
    isRequired: { type: 'boolean' },
    sortOrder: { type: 'integer', minimum: 0 },
  },
  minProperties: 1,
  additionalProperties: false,
};

const BODY_ARCHIVE_QUESTION = {
  type: 'object',
  required: ['isArchived'],
  properties: { isArchived: { type: 'boolean' } },
  additionalProperties: false,
};

const BODY_OPTION = {
  type: 'object',
  required: ['label'],
  properties: {
    label: { type: 'string', minLength: 1, maxLength: 120 },
    score: { type: 'integer' },
    sortOrder: { type: 'integer', minimum: 0 },
  },
  additionalProperties: false,
};

const BODY_SUBMIT_RESPONSE = {
  type: 'object',
  required: ['periodId', 'answers'],
  properties: {
    periodId: { type: 'string' },
    honeypot: { type: 'string' },
    answers: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['questionId'],
        properties: {
          questionId: { type: 'string' },
          optionId: { type: 'string' },
          textValue: { type: 'string', maxLength: 2000 },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

/**
 * Questionnaire and survey routes.
 * Admin: instrument CRUD, versioning (draft → publish freeze), elements/questions/options.
 * Public: active survey payload + submission.
 * All mutation routes enforce CSRF via the auth plugin (session present).
 * @param {import('fastify').FastifyInstance} app
 */
export async function registerQuestionnaireRoutes(app) {
  // ───────── Admin: questionnaire instruments ─────────

  app.get(
    '/admin/questionnaires',
    {
      schema: {
        tags: ['admin'],
        summary: 'List questionnaire instruments',
        querystring: QS_PAGINATION,
      },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR')(request);
      const q = validate(listQuestionnairesQuery, request.query);
      const result = await listQuestionnaires(request.user.id, q);
      return ok(result.data, result.meta);
    },
  );

  app.post(
    '/admin/questionnaires',
    {
      schema: {
        tags: ['admin'],
        summary: 'Create questionnaire instrument',
        body: BODY_CREATE_QUESTIONNAIRE,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(createQuestionnaireSchema, request.body);
      const { questionnaire, version } = await createQuestionnaire(data, request.user.id, request);
      return reply.status(201).send(ok({ questionnaire, version }));
    },
  );

  app.get(
    '/admin/questionnaires/:id',
    {
      schema: { tags: ['admin'], summary: 'Questionnaire detail' },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR')(request);
      const q = await getQuestionnaire(request.params.id);
      return ok(q);
    },
  );

  // ───────── Admin: versions ─────────

  app.get(
    '/admin/questionnaires/:id/versions',
    {
      schema: {
        tags: ['admin'],
        summary: 'List versions of a questionnaire',
        querystring: QS_PAGINATION,
      },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR')(request);
      const q = validate(listVersionsQuery, request.query);
      const result = await listVersions(request.params.id, q);
      return ok(result.data, result.meta);
    },
  );

  app.post(
    '/admin/questionnaires/:id/versions',
    {
      schema: {
        tags: ['admin'],
        summary: 'Create new DRAFT version',
        body: BODY_VERSION,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(createVersionSchema, request.body);
      const version = await createDraftVersion(request.params.id, data, request.user.id, request);
      return reply.status(201).send(ok(version));
    },
  );

  app.get(
    '/admin/questionnaire-versions/:vid',
    {
      schema: { tags: ['admin'], summary: 'Full version tree (elements → questions → options)' },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR')(request);
      const tree = await getVersionTree(request.params.vid);
      return ok(tree);
    },
  );

  app.patch(
    '/admin/questionnaire-versions/:vid',
    {
      schema: {
        tags: ['admin'],
        summary: 'Edit DRAFT version notes',
        body: BODY_VERSION,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(editableVersionSchema, request.body);
      const updated = await updateVersion(request.params.vid, data, request.user.id, request);
      return reply.send(ok(updated));
    },
  );

  app.post(
    '/admin/questionnaire-versions/:vid/publish',
    {
      schema: {
        tags: ['admin'],
        summary: 'Publish (freeze) a DRAFT version',
        body: BODY_VERSION,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(publishVersionSchema, request.body);
      const published = await publishVersion(request.params.vid, data, request.user.id, request);
      return reply.send(ok(published));
    },
  );

  // ───────── Admin: elements ─────────

  app.post(
    '/admin/questionnaire-versions/:vid/elements',
    {
      schema: {
        tags: ['admin'],
        summary: 'Add element to DRAFT version',
        body: BODY_ELEMENT,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(elementSchema, request.body);
      const element = await addElement(request.params.vid, data, request.user.id, request);
      return reply.status(201).send(ok(element));
    },
  );

  app.patch(
    '/admin/questionnaire-versions/:vid/elements/:eid',
    {
      schema: {
        tags: ['admin'],
        summary: 'Edit/reorder element (DRAFT only)',
        body: BODY_ELEMENT,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(elementSchema, request.body);
      const updated = await updateElement(
        request.params.vid,
        request.params.eid,
        data,
        request.user.id,
        request,
      );
      return reply.send(ok(updated));
    },
  );

  // ───────── Admin: questions ─────────

  app.post(
    '/admin/questionnaire-versions/:vid/elements/:eid/questions',
    {
      schema: {
        tags: ['admin'],
        summary: 'Add question to element (DRAFT only)',
        body: BODY_QUESTION,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(questionSchema, request.body);
      const question = await addQuestion(
        request.params.vid,
        request.params.eid,
        data,
        request.user.id,
        request,
      );
      return reply.status(201).send(ok(question));
    },
  );

  app.patch(
    '/admin/questions/:qid',
    {
      schema: {
        tags: ['admin'],
        summary: 'Edit question (DRAFT only)',
        body: BODY_UPDATE_QUESTION,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(updateQuestionSchema, request.body);
      const updated = await updateQuestion(request.params.qid, data, request.user.id, request);
      return reply.send(ok(updated));
    },
  );

  app.post(
    '/admin/questions/:qid/archive',
    {
      schema: {
        tags: ['admin'],
        summary: 'Archive / un-archive question (DRAFT only)',
        body: BODY_ARCHIVE_QUESTION,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(archiveQuestionSchema, request.body);
      const updated = await archiveQuestion(request.params.qid, data, request.user.id, request);
      return reply.send(ok(updated));
    },
  );

  // ───────── Admin: answer options ─────────

  app.post(
    '/admin/questions/:qid/options',
    {
      schema: {
        tags: ['admin'],
        summary: 'Add answer option to question (DRAFT only)',
        body: BODY_OPTION,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(answerOptionSchema, request.body);
      const option = await addAnswerOption(request.params.qid, data, request.user.id, request);
      return reply.status(201).send(ok(option));
    },
  );

  app.patch(
    '/admin/answer-options/:oid',
    {
      schema: {
        tags: ['admin'],
        summary: 'Edit answer option score/label (DRAFT only)',
        body: BODY_OPTION,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(updateAnswerOptionSchema, request.body);
      const updated = await updateAnswerOption(request.params.oid, data, request.user.id, request);
      return reply.send(ok(updated));
    },
  );

  // ───────── Public: active survey ─────────

  app.get(
    '/public/surveys/active',
    {
      schema: {
        tags: ['public'],
        summary: 'Active survey period + published questionnaire payload',
      },
    },
    async () => {
      const survey = await getActiveSurvey();
      return ok(survey);
    },
  );

  app.post(
    '/public/surveys/responses',
    {
      config: {
        rateLimit: { max: 30, timeWindow: '1 minute' },
      },
      schema: {
        tags: ['public'],
        summary: 'Submit a survey response (no PII, reference number returned)',
        body: BODY_SUBMIT_RESPONSE,
      },
    },
    async (request, reply) => {
      const data = validate(submitResponseSchema, request.body);
      const result = await submitResponse(data, request);
      if (result.accepted && result.duplicate) {
        return reply.status(200).send(
          ok({
            submissionRef: result.submissionRef,
            duplicate: true,
            message: 'Duplikasi deteksi — referensi lama dikembalikan.',
          }),
        );
      }
      return reply.status(201).send(
        ok({
          submissionRef: result.submissionRef,
          duplicate: false,
          message: 'Terima kasih, survei Anda telah terkirim.',
        }),
      );
    },
  );
}
