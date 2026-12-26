import { previewImport, commitImport, rollbackImport, listImportBatches } from './service.js';
import { ok } from '../../utils/response.js';
import { AppError } from '../../utils/errors.js';
import { requireAuth, requireRole } from '../auth/session.js';

const QS_IMPORTS = {
  type: 'object',
  properties: {
    page: { type: 'integer', minimum: 1, default: 1 },
    pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    status: { type: 'string', enum: ['DRY_RUN', 'COMMITTED', 'ROLLED_BACK', 'FAILED'] },
  },
  additionalProperties: false,
};

async function uploadFile(request) {
  if (!request.isMultipart()) {
    throw AppError.badRequest(
      'IMPORT_FILE_REQUIRED',
      'Kirim file Excel sebagai multipart/form-data.',
    );
  }
  const file = await request.file();
  if (!file) {
    throw AppError.badRequest('IMPORT_FILE_REQUIRED', 'Pilih file Excel (.xlsx) terlebih dahulu.');
  }
  return file;
}

/**
 * Import routes (Phase 8): upload Excel → dry-run report → transactional commit → rollback.
 * @param {import('fastify').FastifyInstance} app
 */
export async function registerImportRoutes(app) {
  app.post(
    '/admin/imports/preview',
    {
      schema: {
        tags: ['admin'],
        summary:
          'Import preview — parse workbook, detect sheet, map questions, validate rows (no writes)',
      },
      config: { bodyLimit: 8 * 1024 * 1024 }, // uploads
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR')(request);
      const file = await uploadFile(request);
      const preview = await previewImport(file);
      return ok(preview);
    },
  );

  app.post(
    '/admin/imports/commit',
    {
      schema: {
        tags: ['admin'],
        summary: 'Import commit — transactionally create ImportBatch + Responses (answers)',
      },
      config: { bodyLimit: 8 * 1024 * 1024 },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const file = await uploadFile(request);
      const fields = file.fields ?? {};
      const fieldVal = (v) => (v && typeof v === 'object' && 'value' in v ? v.value : v);
      const periodId = fieldVal(fields.periodId) || request.query?.periodId || null;
      const bootstrap =
        String(fieldVal(fields.bootstrap) ?? request.query?.bootstrap ?? '').toLowerCase() ===
        'true';

      // Optional explicit column mapping: JSON object { "<header or normalized header>": questionId }.
      let mappings = {};
      const rawMappings = fieldVal(fields.mappings) ?? request.query?.mappings;
      if (rawMappings) {
        try {
          mappings = typeof rawMappings === 'string' ? JSON.parse(rawMappings) : rawMappings;
        } catch {
          throw AppError.badRequest('IMPORT_MAPPING_INVALID', 'Format pemetaan kolom tidak valid.');
        }
      }

      const batch = await commitImport(
        { file, periodId, bootstrap, mappings },
        request.user.id,
        request,
      );
      return ok(batch);
    },
  );

  app.post(
    '/admin/imports/:id/rollback',
    {
      schema: {
        tags: ['admin'],
        summary: 'Rollback an import batch — remove its responses, mark ROLLED_BACK',
      },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN')(request);
      const batch = await rollbackImport(request.params.id, request.user.id, request);
      return ok(batch);
    },
  );

  app.get(
    '/admin/imports',
    {
      schema: {
        tags: ['admin'],
        summary: 'List import batches (history)',
        querystring: QS_IMPORTS,
      },
    },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR', 'VIEWER')(request);
      const result = await listImportBatches(request.query);
      return ok(result.data, result.meta);
    },
  );
}
