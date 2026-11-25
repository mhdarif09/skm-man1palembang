import { env } from '../../config/index.js';
import { AppError } from '../../utils/errors.js';
import { ok } from '../../utils/response.js';
import { logAudit, AUDIT } from '../../utils/audit.js';
import {
  createSessionValue,
  newCsrfToken,
  sessionCookieOptions,
  csrfCookieOptions,
  CSRF_COOKIE_NAME,
} from '../../utils/session.js';
import { loginSchema, changePasswordSchema, publicUserSchema } from './schemas.js';
import {
  verifyCredentials,
  recordFailedAttempt,
  clearAttempts,
  isBlocked,
  setLastLogin,
  changePassword,
  bumpSessionVersion,
} from './service.js';
import { requireAuth } from './session.js';

/**
 * Auth routes — registered inside /api/v1.
 * @param {import('fastify').FastifyInstance} app
 */
export async function registerAuthRoutes(app) {
  // Login: global rate limit (per IP) + application-level throttle (per IP+username).
  app.post(
    '/auth/login',
    {
      config: {
        rateLimit: { max: env.RATE_LIMIT_AUTH_PER_MIN, timeWindow: '1 minute' },
      },
      schema: {
        tags: ['auth'],
        summary: 'Administrator login',
        body: {
          type: 'object',
          required: ['username', 'password'],
          properties: {
            username: { type: 'string' },
            password: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.badRequest('VALIDATION_ERROR', 'Data tidak valid', parsed.error.issues);
      }
      const { username, password } = parsed.data;

      const throttleKey = `${request.ip}|${username.toLowerCase()}`;
      if (isBlocked(throttleKey, env.AUTH_THROTTLE_MAX)) {
        await logAudit({
          action: AUDIT.AUTH_LOGIN_FAILED,
          metadata: { username, reason: 'THROTTLED' },
          request,
        });
        throw AppError.tooMany(
          'Terlalu banyak percobaan login. Coba lagi dalam satu menit.',
          'LOGIN_THROTTLED',
        );
      }

      const result = await verifyCredentials(username, password);

      if (!result.ok) {
        const count = recordFailedAttempt(throttleKey);
        await logAudit({
          action: AUDIT.AUTH_LOGIN_FAILED,
          metadata: { username, reason: result.reason, attempt: count },
          request,
        });
        // Generic message — never reveal whether the username exists.
        throw AppError.unauthorized('Username atau password salah', 'INVALID_CREDENTIALS');
      }

      clearAttempts(throttleKey);
      await setLastLogin(result.user.id);

      const csrf = newCsrfToken();
      reply.setCookie(
        env.SESSION_COOKIE_NAME,
        createSessionValue(result.user.id, result.sessionVersion),
        sessionCookieOptions(),
      );
      reply.setCookie(CSRF_COOKIE_NAME, csrf, csrfCookieOptions());

      await logAudit({
        action: AUDIT.AUTH_LOGIN,
        userId: result.user.id,
        entityType: 'User',
        entityId: result.user.id,
        request,
      });

      return reply
        .status(200)
        .send(ok({ user: publicUserSchema.parse(result.user), csrfToken: csrf }));
    },
  );

  app.post('/auth/logout', async (request, reply) => {
    if (request.user) {
      // Invalidate every outstanding cookie for this user (server-side).
      await bumpSessionVersion(request.user.id);
      await logAudit({
        action: AUDIT.AUTH_LOGOUT,
        userId: request.user.id,
        entityType: 'User',
        entityId: request.user.id,
        request,
      });
    }
    reply.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    reply.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
    return reply.send(ok({ loggedOut: true }));
  });

  app.get('/auth/me', async (request, reply) => {
    if (!request.user) {
      // Ensure an anonymous visitor still gets a CSRF cookie for later use.
      reply.setCookie(CSRF_COOKIE_NAME, newCsrfToken(), csrfCookieOptions());
      return reply.status(401).send({
        error: { code: 'AUTH_REQUIRED', message: 'Sesi tidak aktif' },
      });
    }
    if (!request.cookies[CSRF_COOKIE_NAME]) {
      reply.setCookie(CSRF_COOKIE_NAME, newCsrfToken(), csrfCookieOptions());
    }
    return reply.send(ok({ user: publicUserSchema.parse(request.user) }));
  });

  app.post('/auth/change-password', async (request, reply) => {
    requireAuth(request);
    const parsed = changePasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.badRequest('VALIDATION_ERROR', 'Data tidak valid', parsed.error.issues);
    }
    await changePassword(request.user.id, parsed.data.currentPassword, parsed.data.newPassword);
    await logAudit({
      action: AUDIT.USER_UPDATE,
      userId: request.user.id,
      entityType: 'User',
      entityId: request.user.id,
      metadata: { field: 'password' },
      request,
    });
    // Password change invalidates all sessions (including this one).
    reply.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    reply.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
    return reply.send(ok({ updated: true, reloginRequired: true }));
  });
}
