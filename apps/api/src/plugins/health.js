import fp from 'fastify-plugin';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { env, isProduction } from '../config/index.js';
import { fail } from '../utils/response.js';

/**
 * OpenAPI documentation + /health and /ready endpoints.
 * /health  → process liveness only
 * /ready   → database readiness + migration state (503 when not ready)
 */
export default fp(async function docsAndHealthPlugin(app) {
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'SKM MAN 1 Palembang API',
        description:
          'Sistem Survei Kepuasan Masyarakat — REST API v1. Public endpoints expose aggregates only.',
        version: '1.0.0',
      },
      servers: [{ url: env.API_BASE_URL }],
      tags: [
        { name: 'system', description: 'Health & readiness' },
        { name: 'auth', description: 'Authentication' },
        { name: 'admin', description: 'Administrative endpoints (session required)' },
        { name: 'public', description: 'Public, rate-limited, aggregate-only endpoints' },
      ],
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true },
    staticCSP: isProduction,
  });

  // Machine-readable spec at the documented path (swagger UI default is /docs/json).
  app.get('/api/v1/openapi.json', { schema: { hide: true } }, async () => app.swagger());

  app.get('/health', { schema: { tags: ['system'], summary: 'Process liveness' } }, async () => ({
    data: {
      status: 'ok',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  }));

  app.get(
    '/ready',
    {
      schema: {
        tags: ['system'],
        summary: 'Database readiness and migration state',
        response: { 200: { description: 'Ready' }, 503: { description: 'Not ready' } },
      },
    },
    async (request, reply) => {
      const { pingDatabase, prisma } = await import('../database/prisma.js');

      const db = await pingDatabase();
      if (!db.ok) {
        request.log.error({ reason: db.reason }, 'readiness check failed: database unreachable');
        return reply.status(503).send(fail('NOT_READY', 'Database tidak tersedia'));
      }

      try {
        const pending = await prisma.$queryRawUnsafe(
          'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL',
        );
        if (Array.isArray(pending) && pending.length > 0) {
          return reply
            .status(503)
            .send(fail('NOT_READY', 'Terdapat migration yang belum dijalankan'));
        }
      } catch {
        // _prisma_migrations missing → migrations never ran
        return reply.status(503).send(fail('NOT_READY', 'Migration belum dijalankan'));
      }

      return reply.status(200).send({ data: { status: 'ready', database: 'ok' } });
    },
  );
});
