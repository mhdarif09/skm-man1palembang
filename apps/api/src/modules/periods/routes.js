import {
  listPeriods,
  getPeriod,
  createPeriod,
  updatePeriod,
  activatePeriod,
  closePeriod,
} from './service.js';
import { createPeriodSchema, updatePeriodSchema, listPeriodsQuery } from './schemas.js';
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

const QS_LIST = {
  type: 'object',
  properties: {
    page: { type: 'integer', minimum: 1, default: 1 },
    pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    status: { type: 'string', enum: ['DRAFT', 'ACTIVE', 'CLOSED'] },
    search: { type: 'string', maxLength: 120 },
  },
  additionalProperties: false,
};

const BODY_PERIOD = {
  type: 'object',
  required: ['code', 'name', 'startsAt', 'endsAt', 'questionnaireVersionId'],
  properties: {
    code: { type: 'string', minLength: 2, maxLength: 32 },
    name: { type: 'string', minLength: 3, maxLength: 120 },
    description: { type: 'string', maxLength: 1000, nullable: true },
    startsAt: { type: 'string' },
    endsAt: { type: 'string' },
    questionnaireVersionId: { type: 'string' },
  },
  additionalProperties: false,
};

const BODY_PERIOD_PATCH = {
  type: 'object',
  minProperties: 1,
  properties: {
    code: { type: 'string', minLength: 2, maxLength: 32 },
    name: { type: 'string', minLength: 3, maxLength: 120 },
    description: { type: 'string', maxLength: 1000, nullable: true },
    startsAt: { type: 'string' },
    endsAt: { type: 'string' },
    questionnaireVersionId: { type: 'string' },
  },
  additionalProperties: false,
};

/**
 * Survey period routes (admin).
 * Lifecycle: create (DRAFT) → activate (ACTIVE, single) → close (CLOSED).
 * @param {import('fastify').FastifyInstance} app
 */
export async function registerPeriodRoutes(app) {
  app.get(
    '/admin/periods',
    {
      schema: {
        tags: ['admin'],
        summary: 'List survey periods',
        querystring: QS_LIST,
      },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR', 'VIEWER')(request);
      const q = validate(listPeriodsQuery, request.query);
      const result = await listPeriods(q);
      return ok(result.data, result.meta);
    },
  );

  app.post(
    '/admin/periods',
    {
      schema: {
        tags: ['admin'],
        summary: 'Create survey period (DRAFT)',
        body: BODY_PERIOD,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(createPeriodSchema, request.body);
      const period = await createPeriod(data, request.user.id, request);
      return reply.status(201).send(ok(period));
    },
  );

  app.get(
    '/admin/periods/:id',
    { schema: { tags: ['admin'], summary: 'Survey period detail' } },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR')(request);
      const period = await getPeriod(request.params.id);
      return ok(period);
    },
  );

  app.patch(
    '/admin/periods/:id',
    {
      schema: {
        tags: ['admin'],
        summary: 'Edit survey period (DRAFT only)',
        body: BODY_PERIOD_PATCH,
      },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const data = validate(updatePeriodSchema, request.body);
      const period = await updatePeriod(request.params.id, data, request.user.id, request);
      return ok(period);
    },
  );

  app.post(
    '/admin/periods/:id/activate',
    {
      schema: { tags: ['admin'], summary: 'Activate a period (only one at a time)' },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const period = await activatePeriod(request.params.id, request.user.id, request);
      return ok(period);
    },
  );

  app.post(
    '/admin/periods/:id/close',
    {
      schema: { tags: ['admin'], summary: 'Close the active period' },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const period = await closePeriod(request.params.id, request.user.id, request);
      return ok(period);
    },
  );
}
