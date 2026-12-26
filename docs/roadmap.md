# Roadmap & Phase Status

## Phase 1 — Repository and environment inspection ✅ DONE

Findings recorded in session + `docs/`:

- Repo contained only a Vite React starter; workspace root, `apps/api`, `packages/shared`, git — all missing.
- None of the specified stack was installed → dependency set installed & pinned (0 `npm audit` vulnerabilities).
- MariaDB 10.11 present locally (not MySQL 8) → dev on MariaDB, production documented as MySQL 8 (user-approved).
- Workbook `SKM MAN 1 PALEMBANG 2026 (Jawaban)(1).xlsx` inspected: 132 rows in `Form Responses 1`,
  `Sheet1` = 10 rows fully duplicated inside the main sheet → import main sheet only, skip overlaps.
- Q3 negatively worded → direction must be explicit, never inferred.
- Aron2id, Prisma engines, ExcelJS verified working on this machine.

## Phase 2 — Architecture and database design ✅ DONE

Deliverables:

- [x] Workspace root `package.json` (npm workspaces), `.gitignore`, `git init`
- [x] `apps/api`, `packages/shared` skeletons, dependency install (0 vulnerabilities)
- [x] `docs/architecture.md` — layering, module contract, design tokens, request lifecycle
- [x] `docs/erd.md` — ERD + 14 tables + design decisions (**awaiting approval**)
- [x] `apps/api/prisma/schema.prisma` — validated by `prisma validate`
- [x] `docs/api.md` — full v1 endpoint map + web routes + WordPress embed
- [x] `docs/security.md` — auth, RBAC, CSRF, headers, rate limits, privacy
- [x] `docs/methodology.md` — **no invented IKM constants**; lists required regulation docs
- [x] `.env.example` + local `apps/api/.env` (gitignored, mode 600)
- [x] Local dev database `skm_man1` created with least-privilege app user
- [x] **ERD approval → first migration** (`20261124161833_init`, `20261124225259_add_session_version`)

## Phase 3 — Application foundation ✅ DONE

Config loader (Zod-validated env), Fastify bootstrap, plugins (logger/cors/helmet/cookie/rate-limit/swagger/error),
response envelope + `AppError`, health/ready, Prisma client singleton, audit helper,
React app shell (router, providers, design tokens, UI component library, layouts).

Checks: lint ✅, prettier ✅, 13 tests ✅, build ✅, `npm audit` 0 ✅.

## Phase 4 — Authentication and administration ✅ DONE

Argon2id login, signed session cookie + `sessionVersion` revocation (logout/password change
invalidates all outstanding cookies), CSRF double-submit on every session mutation,
login throttle (`AUTH_THROTTLE_MAX` per IP+username), RBAC guards (`requireAuth`/`requireRole`),
user management API + UI (`/admin/pengguna`, ADMIN-only, self-lockout guard),
audit log API + viewer (`/admin/audit`, ADMIN/SUPERVISOR), login page, session wiring in the shell.

Checks: lint ✅, prettier ✅, 35 tests ✅ (30 API + 5 web), build ✅, `npm audit` 0 ✅,
browser smoke: login → admin shell → create user → audit trail (0 console errors).

## Phase 5 — Questionnaire and survey engine ✅ DONE

Questionnaire CRUD with versioning/publish freeze, elements, questions, options, ordering,
direction config, archive; public `GET /public/surveys/active` payload + `POST /public/surveys/responses`.

Rules enforced: one DRAFT per questionnaire; publish gate (≥1 element, each with ≥1 active question,
each non-TEXT question needs ≥1 option); PUBLISHED versions immutable; only latest published is live.

Checks: lint ✅, prettier ✅, 44 tests ✅ (incl. 14 new Phase 5), build ✅, `npm audit` 0 ✅.

## Phase 6 — Submission and response management ✅ DONE

Public submission endpoint (validation, honeypot, fingerprint dedupe, idempotent ref),
admin response listing/filter/detail/export (xlsx, csv), survey period lifecycle
(DRAFT → ACTIVE → CLOSED, single ACTIVE policy, DRAFT-only edits), and admin UI pages
(`/admin/periode`, `/admin/respons` with detail dialog and blob download).

## Phase 7 — Calculation engine and analytics

Pure calculation module (direction, weighting, missing-answer policy, versioning, reproducibility),
configuration CRUD + validation gate, results storage, admin analytics (descriptive only),
dashboard aggregates via SQL.

## Phase 8 — Excel import ✅ DONE

Workbook upload → sheet detection → header mapping (verbatim wording) → row validation →
dry-run report → transactional commit → batch record → rollback; duplicate detection by timestamp.
Manual explicit header→question mapping (`mappings`) supported for changed workbook wording;
preview returns `availableQuestions`, report stores `matchedBy`.
Implementation: `apps/api/src/modules/imports/` + `/admin/impor` (ImportPage).

Latest data import: `SKM MAN 1 PALEMBANG DESEMBER 2026 (Jawaban) (1).xlsx` — 138 rows,
6 new responses imported (25 Nov–11 Dec 2026), 132 existing rows deduped, batch recorded.
Active period `PERIODE-20261125` updated to cover 2026 (`SKM MAN 1 Palembang 2026`,
ends 31 Dec 2026) with audit log entry `PERIOD_UPDATE`.

## Phase 9 — Public dashboard and WordPress integration 🔄 IN PROGRESS

Public dashboard endpoints (`/public/dashboard/summary|trends|elements|periods|questions`)
implemented; public `/dashboard` UI and `/embed/dashboard` iframe page built; aggregates only,
rate-limited 60/min/IP. Remaining for phase sign-off: production edge/Nginx CSP `frame-ancestors`
for the main domain, edge caching, and WordPress iframe deployment documentation.

## Phase 10 — Testing and production readiness

Full Vitest suites (calculation, auth, RBAC, submissions, dedupe, versioning, import,
reproducibility, privacy, concurrency), load check, Nginx/systemd/env examples,
build · deploy · rollback · backup/restore guides (no deployment without approval).
