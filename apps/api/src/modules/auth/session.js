import fp from 'fastify-plugin';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../utils/errors.js';
import { parseSessionValue, safeEqual, CSRF_COOKIE_NAME } from '../../utils/session.js';
import { env } from '../../config/index.js';

/**
 * Session authentication plugin.
 * - Parses the signed session cookie on every request (no-op when absent).
 * - Attaches `request.user` when a valid, active session exists.
 * - CSRF double-submit check for state-changing methods.
 *
 * Registered once inside the /api/v1 scope.
 */
export default fp(async function authPlugin(app) {
  app.decorateRequest('user', null);
  app.decorateRequest('csrfToken', null);

  app.addHook('onRequest', async (request, reply) => {
    const raw = request.cookies[env.SESSION_COOKIE_NAME];
    if (!raw) return;

    const unsigned = request.unsignCookie(raw);
    if (!unsigned.valid || !unsigned.value) return;

    const payload = parseSessionValue(unsigned.value);
    if (!payload) return;
    if (payload.exp < Date.now()) {
      reply.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.uid },
      include: { role: true },
    });
    if (!user || !user.isActive || user.sessionVersion !== payload.v) {
      reply.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
      return;
    }

    request.user = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role.name,
    };
    request.csrfToken = request.cookies[CSRF_COOKIE_NAME] ?? null;
  });

  // CSRF: cookie (readable by JS) must equal header on mutations.
  app.addHook('onRequest', async (request) => {
    const method = request.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
    // Only enforce when a session is in play — public survey POSTs are
    // protected by rate limiting + honeypot instead (no ambient credentials).
    if (!request.user) return;

    const header = request.headers['x-csrf-token'];
    const cookie = request.cookies[CSRF_COOKIE_NAME];
    if (!header || !cookie || !safeEqual(header, cookie)) {
      throw AppError.forbidden('Token CSRF tidak valid atau kedaluwarsa', 'CSRF_INVALID');
    }
  });
});

/** Requires an authenticated session (401 otherwise). */
export function requireAuth(request) {
  if (!request.user) throw AppError.unauthorized();
}

/** Requires one of the given roles (403 otherwise). */
export function requireRole(...roles) {
  return (request) => {
    if (!request.user) throw AppError.unauthorized();
    if (!roles.includes(request.user.role)) {
      throw AppError.forbidden('Anda tidak memiliki akses untuk operasi ini');
    }
  };
}
