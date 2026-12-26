import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import { env } from './config/index.js';
import { buildLogger } from './plugins/logger.js';
import errorHandlerPlugin from './plugins/error-handler.js';
import securityPlugin from './plugins/security.js';
import healthPlugin from './plugins/health.js';
import { disconnectDatabase } from './database/prisma.js';

/**
 * Application factory — used by server.js (real run) and tests (.inject()).
 * Plugins are registered in order: security → errors → health → feature modules.
 */
export async function buildApp() {
  const app = Fastify({
    loggerInstance: buildLogger(),
    trustProxy: true, // behind Nginx
    bodyLimit: 1024 * 1024, // 1 MB JSON cap (uploads use multipart with its own limit)
    genReqId: () => crypto.randomUUID(),
    pluginTimeout: 60_000,
    ajv: { customOptions: { removeAdditional: 'all', coerceTypes: true } },
  });

  await app.register(errorHandlerPlugin);
  await app.register(securityPlugin);
  await app.register(multipart, { limits: { fileSize: 16 * 1024 * 1024 } }); // uploads
  await app.register(healthPlugin);

  await app.register(
    async (api) => {
      // Session auth: parses cookies, attaches request.user, enforces CSRF.
      await api.register((await import('./modules/auth/session.js')).default);

      // Feature modules register here under /api/v1/*.
      // Each phase adds its module to src/modules/registry.js — no edits to app.js.
      const { registerModules } = await import('./modules/registry.js');
      await registerModules(api);
    },
    { prefix: '/api/v1' },
  );

  app.addHook('onClose', async () => {
    await disconnectDatabase();
  });

  return app;
}

/** Start the HTTP server (production/dev entry). */
export async function startServer() {
  const app = await buildApp();

  const close = async (signal) => {
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'error during shutdown');
      process.exit(1);
    }
  };
  process.on('SIGTERM', () => close('SIGTERM'));
  process.on('SIGINT', () => close('SIGINT'));

  try {
    await app.listen({ host: env.API_HOST, port: env.API_PORT });
    app.log.info({ env: env.NODE_ENV, docs: `${env.API_BASE_URL}/docs` }, 'SKM API listening');
    return app;
  } catch (err) {
    app.log.error({ err }, 'failed to start server');
    process.exit(1);
  }
}
