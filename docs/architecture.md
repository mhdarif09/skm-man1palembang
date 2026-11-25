# Architecture — SKM MAN 1 Palembang

> Status: **DRAFT — Phase 2 deliverable, awaiting approval.**

## 1. Style

**Modular monolith**, npm workspaces, three packages:

```
skm-man1/
├── apps/
│   ├── web/          @skm/web     React 19 + Vite + Tailwind v4 (public + admin SPA)
│   └── api/          @skm/api     Fastify 5 + Prisma 6 (REST API, OpenAPI)
├── packages/
│   └── shared/       @skm/shared  Zod schemas + constants shared by web & api
├── docs/                        architecture, erd, api, methodology, deployment
└── scripts/                     ops helpers (backup, deploy)
```

No Docker, no microservices. One Node process serves the API; Nginx serves the React build and proxies `/api`.

## 2. Backend layering

```
apps/api/src/
├── server.js                bootstrap: config → plugins → routes → listen/shutdown
├── config/                  env loading + Zod validation (fail fast, never log secrets)
├── plugins/                 fastify plugins: logger, cors, helmet, cookie, rate-limit,
│                            swagger, error-handler, auth (session), csrf
├── middleware/              requireAuth, requireRole, requestId, auditContext
├── modules/                 ← one folder per bounded context, each self-contained:
│   ├── auth/                routes.js · service.js · schemas.js
│   ├── users/
│   ├── surveys/             survey periods
│   ├── questionnaires/      versions, elements, questions, options
│   ├── responses/           public submission + admin listing/export
│   ├── calculations/        ★ pure calculation engine (no Fastify imports)
│   ├── analytics/           descriptive statistics (aggregate SQL)
│   ├── public-dashboard/    cached public aggregates
│   ├── exports/             xlsx/csv
│   ├── imports/             Excel workbook → validation → transaction → rollback
│   └── audit-logs/
├── database/                prisma client singleton + transaction helpers
└── utils/                   errors (AppError), pagination, hashing, ref generation
```

**Module contract** (every module follows it):

```
modules/<name>/
├── routes.js     HTTP layer: parse (Zod) → call service → shape response. No business logic.
├── service.js    Business rules + Prisma queries. No HTTP objects.
├── schemas.js    Zod request/response schemas (also feed OpenAPI)
└── (service functions are unit-testable without a server)
```

**Hard rules**

- Calculation logic lives only in `modules/calculations/` — never in routes, never in React.
- Controllers never compute; they validate, delegate, respond.
- All Prisma access goes through `database/` helpers (single client, `$transaction`).
- Errors thrown as `AppError(code, message, statusCode, details)` → central handler.

## 3. Frontend layering

```
apps/web/src/
├── app/           router, providers (Query, Theme), routes.jsx (lazy imports)
├── layouts/       PublicLayout, AdminLayout, EmbedLayout
├── pages/         route-level components (thin)
├── features/      survey-form/, dashboard/, admin/*  → hooks + components per feature
├── components/    ui/ (Button, Input, Table, Dialog, Badge, EmptyState, Skeleton…)
│                  charts/ (StatCard, TrendChart, DistributionChart, ElementBarChart)
├── hooks/         useSession, usePeriod, useQuestionnaire …
├── services/      api.js (axios instance), *.js per resource (thin wrappers)
├── lib/           cn(), formatters (id-ID dates/numbers), queryKeys
└── styles/        tokens.css (design tokens), base.css
```

- Route-based `React.lazy` for every page (admin and public).
- TanStack Query owns all server state; components never fetch directly with axios.
- **No business logic in components** — validation schemas come from `@skm/shared`, formatting from `lib/`.
- Questionnaire rendering is fully data-driven: `features/survey-form` maps the API payload to field types.

## 4. Design tokens (institutional modern)

```css
--color-primary: #14532d; /* deep green */
--color-primary-2: #166534;
--color-accent: #16a34a;
--color-soft: #dcfce7;
--color-bg: #ffffff;
--color-surface: #f8fafc;
--color-text: #1f2937;
--color-text-muted: #64748b;
--color-border: #e2e8f0;
```

Tailwind v4 `@theme` block maps these to utility classes (`bg-primary`, `text-muted`, …).
Typography: system UI stack, 16px base, 1.5 line-height. No gradients, minimal shadows,
restrained motion, WCAG AA contrast.

## 5. Request lifecycle

```
HTTP → Nginx → Fastify
  1. requestId + structured logging (pino)
  2. CORS allowlist (explicit origins, no wildcard)
  3. Helmet security headers (+ CSP; frame-ancestors only for /embed/dashboard)
  4. rate limit (public 10/min · auth 5/min · admin 120/min per IP)
  5. session cookie auth (HTTP-only, SameSite=Lax) + CSRF double-submit on mutations
  6. Zod validation (body/query/params)
  7. service (business rules, Prisma, $transaction where needed)
  8. response envelope { data, meta } | { error: { code, message, details? } }
  9. audit log on mutations/exports/imports
```

## 6. Response envelope & status codes

| Case                                 | HTTP    | Body                                                      |
| ------------------------------------ | ------- | --------------------------------------------------------- |
| Success                              | 200/201 | `{ "data": …, "meta": { …pagination } }`                  |
| Validation                           | 400     | `error.code = "VALIDATION_ERROR"`, `details` = Zod issues |
| Unauthenticated                      | 401     | `AUTH_REQUIRED`                                           |
| Forbidden                            | 403     | `FORBIDDEN`                                               |
| Not found                            | 404     | `NOT_FOUND`                                               |
| Conflict (dup submit, active period) | 409     | `CONFLICT` + specific code                                |
| Rate limited                         | 429     | `RATE_LIMITED`                                            |
| Server error                         | 500     | `INTERNAL_ERROR`, **no stack trace in production**        |

## 7. Health & readiness

- `GET /health` → `{ status: "ok", uptime }` — process liveness only.
- `GET /ready` → runs `SELECT 1` + checks pending migrations → 200/503. Distinguishes DB readiness from process health.

## 8. Caching & performance

- Public dashboard aggregates: in-process TTL cache (60 s), invalidated on new response import.
- Admin dashboard: SQL `GROUP BY` aggregates only — never loads all rows.
- Exports: streamed via ExcelJS writer; capped rows with an explicit limit param.
- Web: lazy routes, code-split charts, Query `staleTime` per resource.
- API: Prisma connection pool sized via `connection_limit`, prepared statements by default.

## 9. Testing strategy

| Layer                    | Tool                           | Scope                                                                            |
| ------------------------ | ------------------------------ | -------------------------------------------------------------------------------- |
| Calculation engine       | Vitest (pure functions)        | scoring, direction, weighting, missing answers, category bounds, reproducibility |
| Auth / RBAC              | Vitest + Fastify `.inject()`   | login throttle, session, role gates                                              |
| Submissions              | `.inject()`                    | validation, duplicate prevention, concurrency                                    |
| Questionnaire versioning | Vitest + DB                    | published version immutability, history reads                                    |
| Excel import             | Vitest + real workbook fixture | sheet detection, dedupe, rollback, summary counts                                |
| Public dashboard privacy | `.inject()`                    | no respondent-level fields in any public payload                                 |
