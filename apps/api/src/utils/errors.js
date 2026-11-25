/**
 * Central application error.
 * Thrown anywhere in services; converted to the standard JSON envelope by the
 * error-handler plugin. Never carries stack traces to the client.
 */
export class AppError extends Error {
  /**
   * @param {string} code    machine-readable error code (e.g. "NOT_FOUND")
   * @param {string} message human-readable message safe to show to clients
   * @param {number} statusCode HTTP status
   * @param {unknown} [details] structured details (validation issues etc.)
   */
  constructor(code, message, statusCode = 500, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.expose = statusCode < 500;
  }

  static badRequest(code, message, details) {
    return new AppError(code, message, 400, details);
  }

  static unauthorized(message = 'Autentikasi diperlukan', code = 'AUTH_REQUIRED') {
    return new AppError(code, message, 401);
  }

  static forbidden(message = 'Anda tidak memiliki akses', code = 'FORBIDDEN') {
    return new AppError(code, message, 403);
  }

  static notFound(message = 'Data tidak ditemukan', code = 'NOT_FOUND') {
    return new AppError(code, message, 404);
  }

  static conflict(code, message, details) {
    return new AppError(code, message, 409, details);
  }

  static tooMany(message = 'Terlalu banyak permintaan', code = 'RATE_LIMITED') {
    return new AppError(code, message, 429);
  }
}

/** Wraps a Zod error into an AppError with per-field details. */
export function fromZodError(error) {
  const details = error.issues.map((i) => ({
    path: i.path.join('.'),
    message: i.message,
    code: i.code,
  }));
  return AppError.badRequest('VALIDATION_ERROR', 'Data tidak valid', details);
}
