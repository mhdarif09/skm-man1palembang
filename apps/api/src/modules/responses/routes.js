import { listResponses, getResponseDetail, exportResponses } from './service.js';
import { listResponsesQuery, exportResponsesQuery } from './schemas.js';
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
    periodId: { type: 'string' },
    source: { type: 'string', enum: ['WEB', 'IMPORT'] },
    from: { type: 'string' },
    to: { type: 'string' },
  },
  additionalProperties: false,
};

const QS_EXPORT = {
  type: 'object',
  properties: {
    format: { type: 'string', enum: ['csv', 'xlsx'], default: 'csv' },
    periodId: { type: 'string' },
    source: { type: 'string', enum: ['WEB', 'IMPORT'] },
    from: { type: 'string' },
    to: { type: 'string' },
  },
  additionalProperties: false,
};

/**
 * Admin response routes — paginated listing, detail, export (csv/xlsx).
 * No PII is exposed: responses carry opaque references and verbatim answers only.
 * @param {import('fastify').FastifyInstance} app
 */
export async function registerResponseRoutes(app) {
  app.get(
    '/admin/responses',
    {
      schema: {
        tags: ['admin'],
        summary: 'List responses (paginated, filterable)',
        querystring: QS_LIST,
      },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR', 'VIEWER')(request);
      const q = validate(listResponsesQuery, request.query);
      const result = await listResponses(q);
      return ok(result.data, result.meta);
    },
  );

  app.get(
    '/admin/responses/export',
    {
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute' },
      },
      schema: {
        tags: ['admin'],
        summary: 'Export responses as CSV or XLSX',
        querystring: QS_EXPORT,
      },
    },
    async (request, reply) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR')(request);
      const q = validate(exportResponsesQuery, request.query);
      const file = await exportResponses(q, request.user.id, request);
      return reply
        .header('Content-Type', file.contentType)
        .header('Content-Disposition', `attachment; filename="${file.filename}"`)
        .header('X-Row-Count', String(file.rowCount))
        .send(file.buffer);
    },
  );

  app.get(
    '/admin/responses/:id',
    { schema: { tags: ['admin'], summary: 'Response detail with verbatim answers' } },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR', 'VIEWER')(request);
      const detail = await getResponseDetail(request.params.id);
      return ok(detail);
    },
  );
}
