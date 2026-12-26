# Security Strategy — SKM MAN 1 Palembang

## 1. Authentication & sessions

- **Argon2id** password hashing (`argon2` native, verified working in this environment):
  `m=65536, t=3, p=1` defaults; hash re-verified on login.
- Session = signed (HMAC-SHA256, `SESSION_SECRET`) HTTP-only cookie carrying the user id,
  `sessionVersion`, and expiry. Every request re-checks the active user and matching
  `sessionVersion`, so logout, password change, or admin reset bumps `sessionVersion` and
  invalidates all outstanding session cookies. Cookie flags: `HTTP-only`, `SameSite=Lax`,
  `Secure` (prod), `Path=/`.
- **Login throttling**: 5 failed attempts/min per IP+username (sliding window, fixed — no
  backoff multiplier), route-level IP limit on `/auth/login`, always generic error messages
  error message ("username atau password salah") to prevent user enumeration.
- Passwords never logged, never returned, never stored in audit metadata.

## 2. Authorization

Three fixed roles (no dynamic permission table — avoid over-engineering):

| Role         | Access                                                                             |
| ------------ | ---------------------------------------------------------------------------------- |
| `ADMIN`      | everything: users, questionnaires, periods, imports, calculations, audit           |
| `SUPERVISOR` | read everything + exports + run calculations; no user management, no import commit |
| `VIEWER`     | read-only dashboards, responses, analytics                                         |

Enforced by `requireAuth` + `requireRole` Fastify decorators on every `/admin/*` route
(default deny: unlisted routes are private).

## 3. CSRF

Double-submit cookie: non-HTTP-only `skm_csrf` cookie + `X-CSRF-Token` header required on all
state-changing requests. Server compares with `timingSafeEqual`. Origin header checked against
`APP_ORIGIN`.

## 4. Transport & headers (via `@fastify/helmet`)

- `Content-Security-Policy`: default-src 'self'; img-src 'self' data:; frame-src 'self';
  **`frame-ancestors 'self' https://man1palembang.sch.id` only on `/embed/dashboard`**,
  `frame-ancestors 'none'` elsewhere. No wildcard origins anywhere.
  Helmet enforces the API baseline; the web/edge layer (Nginx) must emit the embed-specific
  `frame-ancestors` header when serving the SPA's `/embed/dashboard` route.
- `Strict-Transport-Security` (prod), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`
  (embed route relies on CSP frame-ancestors), `Permissions-Policy` minimal.

## 5. CORS

Explicit allowlist only: `https://man1palembang.sch.id`, `https://skm.man1palembang.sch.id`
(prod) / `http://127.0.0.1:5173` (dev). `credentials: true`, no wildcard, methods limited,
headers limited.

## 6. Input validation & injection

- Zod schema on **every** body/query/params boundary; unknown keys stripped (`strict` where safe).
- Prisma parameterized queries only — no raw string SQL; if raw SQL is ever needed, use
  `$queryRaw` with tagged templates exclusively.
- Text fields length-capped (feedback ≤ 2000 chars) to bound storage/DoS.

## 7. Rate limiting (`@fastify/rate-limit`)

| Surface              | Limit                             |
| -------------------- | --------------------------------- |
| Public survey submit | 10/min/IP                         |
| Public dashboard     | 60/min/IP                         |
| Auth login           | 5/min/IP (+ per-username counter) |
| Admin API            | 120/min/IP                        |
| Import upload        | 5/min/IP, max file size 5 MB      |

## 8. Public survey abuse protection

- Honeypot field (hidden; bots fill it → silently rejected).
- Fingerprint dedupe: `SHA-256(periodId + questionnaireVersion + normalized answers + feedback)`
  stored in `responses.fingerprint_hash` with unique-ish index → duplicate submissions return
  the same `submissionRef` (idempotent, no double counting).
- Server-side re-validation of answers against the **published** questionnaire version
  (client payload is never trusted).
- Only active periods accept submissions; closed periods return 409.

## 9. Data privacy

- No respondent PII collected or stored (no name, email, phone, NIK, IP of respondent beyond
  rate-limit bucketing which is not persisted to `responses`).
- `submissionRef` is random (no sequential enumeration).
- Public endpoints expose **aggregates only** — enforced by response shaping + a privacy test
  asserting no `response_answers`/`raw_value`/`text_value` fields appear in public payloads.
- Exports are admin-only, audited (`EXPORT` action with filters in metadata).

## 10. Errors & logging

- Central error handler; production responses = `{ error: { code, message } }` only —
  stack traces go to logs, never to clients.
- Pino structured logs with `requestId`; secrets/Authorization/Cookie headers redacted.
- `.env` gitignored (verified via `git check-ignore`), `.env.example` committed with placeholders.
  DB credentials never appear in API responses or WordPress integration docs.

## 11. Audit logging

`audit_logs` written (in the same transaction where applicable) for:
`AUTH_LOGIN`, `AUTH_LOGIN_FAILED`, `AUTH_LOGOUT`, `USER_*`, `QUESTIONNAIRE_*`, `QUESTION_*`,
`PERIOD_*`, `CALCULATION_*`, `IMPORT_PREVIEW/COMMIT/ROLLBACK`, `EXPORT`,
and all admin mutations. Metadata stores before/after diffs — never password hashes.

## 12. Infrastructure (deployment phase — requires approval)

- Dedicated non-root systemd user, systemd unit with `ProtectSystem=strict`,
  `NoNewPrivileges`, writable only `RuntimeDirectory` + upload temp.
- Nginx: TLS via certbot, `server_tokens off`, rate limits at edge, `/api` proxy to Fastify,
  static React build with immutable asset caching.
- MySQL 8 in production with a least-privilege app account (no DDL for runtime user;
  migrations run as a separate deploy-time user).
- Nightly DB backups (`mysqldump` + retention), restore runbook in `docs/deployment.md`.
- Nothing is deployed or reconfigured without explicit approval.
