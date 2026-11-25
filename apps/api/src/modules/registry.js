/**
 * Route module registry.
 * Every feature module exports a `register*Routes(app)` function and is added
 * here once. Keeps app.js stable as phases are delivered.
 *
 * @param {import('fastify').FastifyInstance} app  scoped to /api/v1
 */
export async function registerModules(app) {
  const registrars = [
    // Phase 4: auth, users, audit
    (await import('./auth/routes.js')).registerAuthRoutes,
    (await import('./admin/routes.js')).registerAdminRoutes,
    // Phase 5: questionnaires, surveys
    (await import('./questionnaire/routes.js')).registerQuestionnaireRoutes,
    // Phase 6: periods + responses
    (await import('./periods/routes.js')).registerPeriodRoutes,
    (await import('./responses/routes.js')).registerResponseRoutes,
    // Phase 7: calculations, analytics
    // Phase 8: imports, exports
    (await import('./imports/routes.js')).registerImportRoutes,
    // Phase 9: public dashboard
    (await import('./public/routes.js')).registerPublicRoutes,
  ];

  for (const register of registrars) {
    await register(app);
  }
}
