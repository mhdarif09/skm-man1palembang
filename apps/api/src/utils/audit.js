import { prisma } from '../database/prisma.js';

/**
 * Writes an audit record. Never throws into the request path — a failed audit
 * write is logged instead of breaking the operation that triggered it.
 *
 * @param {{
 *   action: string,
 *   userId?: string|null,
 *   entityType?: string|null,
 *   entityId?: string|null,
 *   metadata?: object|null,
 *   request?: import('fastify').FastifyRequest|null,
 *   importBatchId?: string|null,
 * }} entry
 */
export async function logAudit(entry) {
  const {
    action,
    userId = null,
    entityType = null,
    entityId = null,
    metadata = null,
    request = null,
    importBatchId = null,
  } = entry;

  try {
    await prisma.auditLog.create({
      data: {
        action,
        userId,
        entityType,
        entityId,
        metadata: metadata ?? undefined,
        importBatchId,
        ip: request?.ip ?? null,
        userAgent: request?.headers?.['user-agent']?.slice(0, 300) ?? null,
      },
    });
  } catch (err) {
    // Audit failures must never break the main flow, but must be visible.
    request?.log?.error?.({ err, action }, 'failed to write audit log');
  }
}

/** Common audit actions — single source of truth. */
export const AUDIT = {
  AUTH_LOGIN: 'AUTH_LOGIN',
  AUTH_LOGIN_FAILED: 'AUTH_LOGIN_FAILED',
  AUTH_LOGOUT: 'AUTH_LOGOUT',
  USER_CREATE: 'USER_CREATE',
  USER_UPDATE: 'USER_UPDATE',
  PERIOD_CREATE: 'PERIOD_CREATE',
  PERIOD_UPDATE: 'PERIOD_UPDATE',
  PERIOD_ACTIVATE: 'PERIOD_ACTIVATE',
  PERIOD_CLOSE: 'PERIOD_CLOSE',
  QUESTIONNAIRE_CREATE: 'QUESTIONNAIRE_CREATE',
  QUESTIONNAIRE_VERSION_CREATE: 'QUESTIONNAIRE_VERSION_CREATE',
  QUESTIONNAIRE_VERSION_PUBLISH: 'QUESTIONNAIRE_VERSION_PUBLISH',
  QUESTION_UPDATE: 'QUESTION_UPDATE',
  QUESTION_ARCHIVE: 'QUESTION_ARCHIVE',
  CALCULATION_CONFIG_CREATE: 'CALCULATION_CONFIG_CREATE',
  CALCULATION_CONFIG_VALIDATE: 'CALCULATION_CONFIG_VALIDATE',
  CALCULATION_RUN: 'CALCULATION_RUN',
  IMPORT_PREVIEW: 'IMPORT_PREVIEW',
  IMPORT_COMMIT: 'IMPORT_COMMIT',
  IMPORT_ROLLBACK: 'IMPORT_ROLLBACK',
  EXPORT: 'EXPORT',
  RESPONSE_SUBMIT: 'RESPONSE_SUBMIT',
};
