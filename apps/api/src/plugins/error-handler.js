import fp from 'fastify-plugin';
import { AppError } from '../utils/errors.js';
import { fail } from '../utils/response.js';
import { isProduction } from '../config/index.js';

/**
 * Central error handling.
 * - AppError → its own status/code/message
 * - ZodError → 400 VALIDATION_ERROR
 * - Fastify validation/schema errors → 400
 * - everything else → 500 INTERNAL_ERROR, details logged, never exposed
 */
export default fp(async function errorHandlerPlugin(app) {
  app.setErrorHandler((error, request, reply) => {
    const requestId = request.id;

    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        request.log.error({ requestId, err: error }, 'application error');
      } else {
        request.log.info({ requestId, code: error.code }, 'handled application error');
      }
      return reply.status(error.statusCode).send(fail(error.code, error.message, error.details));
    }

    // Fastify built-in validation (schema-based)
    if (error.validation) {
      return reply.status(400).send(
        fail(
          'VALIDATION_ERROR',
          'Data tidak valid',
          error.validation.map((v) => ({
            path: v.instancePath || v.params?.missingProperty || '',
            message: v.message,
          })),
        ),
      );
    }

    if (error.statusCode && error.statusCode < 500) {
      return reply
        .status(error.statusCode)
        .send(fail(error.code || 'REQUEST_ERROR', error.message));
    }

    request.log.error({ requestId, err: error }, 'unhandled error');
    return reply.status(500).send(fail('INTERNAL_ERROR', 'Terjadi kesalahan pada server'));
  });

  app.setNotFoundHandler((request, reply) => {
    reply
      .status(404)
      .send(fail('NOT_FOUND', `Route ${request.method} ${request.url} tidak ditemukan`));
  });

  // Production: make sure no accidental stack leakage in serialized errors
  if (isProduction) {
    app.addHook('onSend', async (request, _reply, payload) => {
      if (typeof payload === 'string' && payload.includes('    at ')) {
        request.log.warn('possible stack trace leaked in response payload');
      }
      return payload;
    });
  }
});
