# API Design — v1

> Base path: `/api/v1`. All JSON. OpenAPI served at `/api/v1/openapi.json` + `/docs`.

## Envelope

```jsonc
// success
{ "data": { … }, "meta": { "page": 1, "pageSize": 20, "total": 132 } }

// error
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [ … ] } }
```

## Endpoints

### System

| Method | Path                            | Auth | Notes                                        |
| ------ | ------------------------------- | ---- | -------------------------------------------- |
| GET    | `/health`                       | –    | process liveness                             |
| GET    | `/ready`                        | –    | DB ping + migration state (503 if not ready) |
| GET    | `/api/v1/openapi.json`, `/docs` | –    | OpenAPI 3 + Swagger UI                       |

### Auth

| Method | Path                           | Auth           | Notes                                                                            |
| ------ | ------------------------------ | -------------- | -------------------------------------------------------------------------------- |
| POST   | `/api/v1/auth/login`           | –              | rate-limited 5/min; Argon2id verify; sets HTTP-only session cookie + CSRF cookie |
| POST   | `/api/v1/auth/logout`          | session        | clears session + CSRF cookies                                                    |
| GET    | `/api/v1/auth/me`              | session        | `{ user: { id, username, fullName, role } }`                                     |
| POST   | `/api/v1/auth/change-password` | session + CSRF | changes own password (min 12, mixed case + digit)                                |

### Admin — users

| Method | Path                      | Auth         | Notes                                                                 |
| ------ | ------------------------- | ------------ | --------------------------------------------------------------------- |
| GET    | `/api/v1/admin/users`     | ADMIN        | paginated; `search`, `role`, `isActive` filters                       |
| POST   | `/api/v1/admin/users`     | ADMIN + CSRF | create (argon2id hash); 409 on duplicate username/email               |
| PATCH  | `/api/v1/admin/users/:id` | ADMIN + CSRF | edit profile/role/active; optional password reset; self-lockout guard |

### Admin — dashboard

| Method | Path                               | Notes                                                                                                     |
| ------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/admin/dashboard/summary`  | totals, active period, official IKM (if validated), internal index, distribution — **aggregate SQL only** |
| GET    | `/api/v1/admin/dashboard/trends`   | responses per day/week for active + previous period                                                       |
| GET    | `/api/v1/admin/dashboard/elements` | per-element averages                                                                                      |
| GET    | `/api/v1/admin/dashboard/recent`   | last N submissions (ref, time, no personal data)                                                          |

### Admin — survey periods

| Method | Path                                 | Notes                                     |
| ------ | ------------------------------------ | ----------------------------------------- |
| GET    | `/api/v1/admin/periods`              | list + filter `status`, `search`          |
| POST   | `/api/v1/admin/periods`              | create (DRAFT)                            |
| GET    | `/api/v1/admin/periods/:id`          | detail                                    |
| PATCH  | `/api/v1/admin/periods/:id`          | edit (DRAFT only for dates/questionnaire) |
| POST   | `/api/v1/admin/periods/:id/activate` | transactional single-active policy        |
| POST   | `/api/v1/admin/periods/:id/close`    | closes period                             |

### Admin — questionnaires

| Method | Path                                                                | Notes                                             |
| ------ | ------------------------------------------------------------------- | ------------------------------------------------- |
| GET    | `/api/v1/admin/questionnaires`                                      | list instruments                                  |
| POST   | `/api/v1/admin/questionnaires`                                      | create instrument                                 |
| GET    | `/api/v1/admin/questionnaires/:id/versions`                         | version list                                      |
| POST   | `/api/v1/admin/questionnaires/:id/versions`                         | new DRAFT version                                 |
| GET    | `/api/v1/admin/questionnaire-versions/:vid`                         | full tree: elements → questions → options         |
| PATCH  | `/api/v1/admin/questionnaire-versions/:vid`                         | edit DRAFT only                                   |
| POST   | `/api/v1/admin/questionnaire-versions/:vid/publish`                 | freezes version                                   |
| POST   | `/api/v1/admin/questionnaire-versions/:vid/elements`                | add element                                       |
| PATCH  | `/api/v1/admin/questionnaire-versions/:vid/elements/:eid`           | edit/reorder (DRAFT)                              |
| POST   | `/api/v1/admin/questionnaire-versions/:vid/elements/:eid/questions` | add question                                      |
| PATCH  | `/api/v1/admin/questions/:qid`                                      | edit (DRAFT only; label/direction/required/order) |
| POST   | `/api/v1/admin/questions/:qid/archive`                              | archive obsolete question                         |
| POST   | `/api/v1/admin/questions/:qid/options`                              | add option                                        |
| PATCH  | `/api/v1/admin/answer-options/:oid`                                 | edit score/label (DRAFT only)                     |

### Admin — responses

| Method | Path                             | Notes                                                                               |
| ------ | -------------------------------- | ----------------------------------------------------------------------------------- |
| GET    | `/api/v1/admin/responses`        | pagination + filters: `periodId`, `from`, `to`, `search` (ref), `source`            |
| GET    | `/api/v1/admin/responses/:id`    | detail with answers (raw + score)                                                   |
| GET    | `/api/v1/admin/responses/export` | streamed export; query `format=csv\|xlsx`, plus same filters as list; `X-Row-Count` |

### Admin — analytics (descriptive, NOT official IKM)

| Method | Path                                | Notes                                                |
| ------ | ----------------------------------- | ---------------------------------------------------- |
| GET    | `/api/v1/admin/analytics/summary`   | response counts, avg score/question, distribution    |
| GET    | `/api/v1/admin/analytics/questions` | per-question average + distribution                  |
| GET    | `/api/v1/admin/analytics/compare`   | period-over-period comparison                        |
| GET    | `/api/v1/admin/analytics/feedback`  | feedback list w/ pagination + simple keyword summary |

### Admin — calculations

| Method | Path                                                     | Notes                                                              |
| ------ | -------------------------------------------------------- | ------------------------------------------------------------------ |
| GET    | `/api/v1/admin/calculations/configurations`              | versioned methodology configs                                      |
| POST   | `/api/v1/admin/calculations/configurations`              | create DRAFT config                                                |
| POST   | `/api/v1/admin/calculations/configurations/:id/validate` | marks VALIDATED (requires regulation ref + eligibility check pass) |
| POST   | `/api/v1/admin/calculations/run`                         | `{ periodId, configurationId }` → stores `calculation_results`     |
| GET    | `/api/v1/admin/calculations/results`                     | stored results per period with kind separation                     |

### Admin — imports & exports

| Method | Path                                 | Notes                                                                                                                                                                                         |
| ------ | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/v1/admin/imports/preview`      | multipart `file`; sheet detection + dry-run report (no writes); returns `mappedQuestions` + `availableQuestions`                                                                              |
| POST   | `/api/v1/admin/imports/commit`       | multipart `file`; optional `mappings` JSON (`{ "<header>": questionId }`) + `bootstrap=true`; transactional, creates `import_batches`; duplicate rows skipped by timestamp+answer fingerprint |
| POST   | `/api/v1/admin/imports/:id/rollback` | removes batch responses, marks ROLLED_BACK                                                                                                                                                    |
| GET    | `/api/v1/admin/imports`              | batch history (`page`, `pageSize`, `status`)                                                                                                                                                  |

Import rules: main sheet only; headers are matched verbatim (normalized) to non-archived questions
of the period's PUBLISHED version. If a workbook header wording changed, an explicit admin mapping
wins over automatic matching and is validated against questions in that version
(`IMPORT_MAPPING_INVALID` on unknown ids/format). `bootstrap=true` is only allowed when no period
is active and creates the questionnaire/period structure from the workbook. Each commit stores its
report including `matchedBy` (`label` | `mapping` | `created`).

### Admin — audit

| Method | Path                       | Notes                                                                                |
| ------ | -------------------------- | ------------------------------------------------------------------------------------ |
| GET    | `/api/v1/admin/audit-logs` | ADMIN/SUPERVISOR; filters: `action`, `entityType`, `userId`, `from`, `to`; paginated |

### Public (no auth, rate-limited, cacheable)

| Method | Path                                 | Notes                                                                                           |
| ------ | ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/public/surveys/active`      | active period + full questionnaire payload (published version)                                  |
| POST   | `/api/v1/public/surveys/responses`   | submit; validates against the **live version**; dedupe via fingerprint; returns `submissionRef` |
| GET    | `/api/v1/public/dashboard/summary`   | active period, respondent count, descriptive average score (aggregated only)                    |
| GET    | `/api/v1/public/dashboard/trends`    | monthly/daily response counts for active period (empty when no active period)                   |
| GET    | `/api/v1/public/dashboard/elements`  | per-element public averages                                                                     |
| GET    | `/api/v1/public/dashboard/periods`   | completed periods list                                                                          |
| GET    | `/api/v1/public/dashboard/questions` | per-question answer distribution (options + monthly breakdown, aggregates only)                 |

**Public payload guarantees:** no respondent identities, no raw response rows, no admin fields;
aggregate values only; cached 60 s.

## Web routes

| Route                | Page                                                    |
| -------------------- | ------------------------------------------------------- |
| `/`                  | Homepage (identity, active period, CTA, public summary) |
| `/survei`            | Dynamic survey form                                     |
| `/survei/konfirmasi` | Confirmation (ref number, no personal data)             |
| `/dashboard`         | Public satisfaction dashboard                           |
| `/embed/dashboard`   | Standalone embeddable dashboard (no nav, iframe-safe)   |
| `/admin/login`       | Login                                                   |
| `/admin`             | Admin dashboard                                         |
| `/admin/periode`     | Period management                                       |
| `/admin/kuesioner`   | Questionnaire management                                |
| `/admin/respons`     | Response listing/detail/export                          |
| `/admin/analitik`    | Analytics                                               |
| `/admin/impor`       | Excel import (preview → commit → rollback)              |
| `/admin/kalkulasi`   | Calculation configs & results                           |
| `/admin/audit`       | Audit logs                                              |

## WordPress integration

```html
<iframe
  src="https://skm.man1palembang.sch.id/embed/dashboard"
  width="100%"
  height="650"
  loading="lazy"
  title="Dashboard SKM MAN 1 Palembang"
  style="border:0;"
></iframe>
```

- `frame-ancestors` CSP on the embed route restricted to `https://man1palembang.sch.id` (no wildcard).
- CORS allowlist: `https://man1palembang.sch.id`, `https://skm.man1palembang.sch.id`.
- Public endpoints rate-limited; aggregates cached; no credentials ever exposed to WordPress.
