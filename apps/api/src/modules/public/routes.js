import { ok } from '../../utils/response.js';
import {
  publicDashboardSummary,
  publicDashboardTrends,
  publicDashboardElements,
  publicDashboardPeriods,
  publicDashboardQuestions,
} from './service.js';

const PUBLIC_RATE_LIMIT = { max: 30, timeWindow: '1 minute' };

/**
 * Public dashboard routes (Phase 9).
 * Aggregates only — no PII, no personal data, no admin fields.
 * @param {import('fastify').FastifyInstance} app
 */
export async function registerPublicRoutes(app) {
  app.get(
    '/public/dashboard/summary',
    {
      schema: {
        tags: ['public'],
        summary: 'Public dashboard — totals + descriptive averages (aggregates only)',
        config: { rateLimit: PUBLIC_RATE_LIMIT },
      },
    },
    async () => ok(await publicDashboardSummary()),
  );

  app.get(
    '/public/dashboard/trends',
    {
      schema: {
        tags: ['public'],
        summary: 'Public dashboard — monthly + daily response counts for the active period',
        config: { rateLimit: PUBLIC_RATE_LIMIT },
      },
    },
    async () => ok(await publicDashboardTrends()),
  );

  app.get(
    '/public/dashboard/elements',
    {
      schema: {
        tags: ['public'],
        summary: 'Public dashboard — per-element averages across the active period',
        config: { rateLimit: PUBLIC_RATE_LIMIT },
      },
    },
    async () => ok(await publicDashboardElements()),
  );

  app.get(
    '/public/dashboard/periods',
    {
      schema: {
        tags: ['public'],
        summary: 'Public dashboard — completed periods list',
        config: { rateLimit: PUBLIC_RATE_LIMIT },
      },
    },
    async () => ok(await publicDashboardPeriods()),
  );

  app.get(
    '/public/dashboard/questions',
    {
      schema: {
        tags: ['public'],
        summary: 'Public dashboard — per-question answer distribution (aggregates only)',
        config: { rateLimit: PUBLIC_RATE_LIMIT },
      },
    },
    async () => ok(await publicDashboardQuestions()),
  );
}
