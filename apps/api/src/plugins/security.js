import fp from 'fastify-plugin';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { env, isProduction } from '../config/index.js';

/**
 * Security baseline: CORS allowlist, helmet headers, cookies, rate limiting.
 * Applied to every request; per-route limits override the global default.
 */
export default fp(async function securityPlugin(app) {
  const allowedOrigins = [env.APP_ORIGIN, env.PUBLIC_APP_URL, ...env.EMBED_ALLOWED_ORIGINS];

  await app.register(cors, {
    origin(origin, cb) {
      // Same-origin / server-to-server requests have no Origin header.
      if (!origin) return cb(null, true);
      // Disallowed origin → no CORS headers (browser blocks it). Never a 500.
      if (allowedOrigins.includes(origin)) return cb(null, true);
      cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Accept'],
    maxAge: 600,
  });

  await app.register(helmet, {
    contentSecurityPolicy: isProduction
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:'],
            fontSrc: ["'self'", 'data:'],
            connectSrc: ["'self'", ...allowedOrigins],
            frameSrc: ["'self'"],
            // Default: nobody may frame us. The embed route overrides this.
            frameAncestors: ["'self'"],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
          },
        }
      : false,
    crossOriginEmbedderPolicy: false,
    // The embeddable dashboard must be frameable by the institutional site.
    frameguard: { action: 'sameorigin' },
    hsts: isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });

  await app.register(cookie, {
    secret: env.SESSION_SECRET,
    parseOptions: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      path: '/',
    },
  });

  await app.register(rateLimit, {
    global: false, // limits are declared per-route
    keyGenerator: (request) => request.ip,
    errorResponseBuilder: () => ({
      error: { code: 'RATE_LIMITED', message: 'Terlalu banyak permintaan, coba lagi nanti' },
    }),
  });
});
