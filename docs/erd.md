# ERD — Sistem SKM MAN 1 Palembang

> Status: **DRAFT — awaiting approval before the first migration is executed.**
> Schema source: `apps/api/prisma/schema.prisma` (validated with `prisma validate`).

## 1. Entity overview

```
┌──────────────┐       ┌──────────────────────┐
│ roles        │       │ import_batches       │
│──────────────│       │──────────────────────│
│ id       PK  │◄──┐   │ id               PK  │
│ name     UQ  │   │   │ filename             │
│ description  │   │   │ file_hash            │
└──────┬───────┘   │   │ sheet_name           │
       │ 1         │   │ status               │
       │           │   │ row_total/imported/… │
       │ N         │   │ report (JSON)        │
┌──────┴───────┐   │   │ performed_by_id  FK  │
│ users        │   │   └──────┬───────────────┘
│──────────────│   │          │ 1
│ id       PK  │   │          │ N
│ role_id  FK  │   │   ┌──────┴───────────────┐
│ username UQ  │   │   │ responses            │
│ email    UQ  │   │   │──────────────────────│
│ password_hash│   │   │ id               PK  │
│ is_active    │   │   │ period_id       FK  │
│ last_login_at│   │   │ questionnaire_ver FK │
└──┬───────────┘   │   │ submission_ref   UQ  │
   │               │   │ source               │
   │ 1:N (audit)   │   │ import_batch_id  FK  │──┘
   │               │   │ fingerprint_hash     │
   │               │   │ submitted_at         │
   │               │   └──────┬───────────────┘
   │               │          │ 1
   │               │          │ N
   │               │   ┌──────┴───────────────┐   ┌──────────────────┐
   │               │   │ response_answers     │──►│ questions        │
   │               │   │──────────────────────│   │──────────────────│
   │               │   │ id               PK  │   │ id           PK  │
   │               │   │ response_id      FK  │   │ element_id   FK  │
   │               │   │ question_id      FK  │   │ code         UQ │
   │               │   │ answer_option_id FK  │   │ label            │
   │               │   │ raw_value (verbatim)│   │ type             │
   │               │   │ text_value           │   │ direction        │
   │               │   │ score (snapshot)     │   │ is_required      │
   │               │   │ direction (snapshot) │   │ is_archived      │
   │               │   └──────────────────────┘   │ sort_order       │
   │               │          ▲                   └──────┬───────────┘
   │               │          │ N:1                       │ N:1
   │               │   ┌──────┴───────────┐   ┌───────────┴───────────┐
   │               │   │ answer_options   │   │ questionnaire_elements│
   │               │   │─────────────────│   │───────────────────────│
   │               │   │ id          PK   │   │ id                PK  │
   │               │   │ question_id FK   │   │ questionnaire_ver FK  │
   │               │   │ label      UQ(q) │   │ code              UQ  │
   │               │   │ score          │   │ name                  │
   │               │   │ sort_order     │   │ weight                │
   │               │   └─────────────────┘   │ is_official_ikm_elem  │
   │               │                         └───────────┬───────────┘
   │               │                                     │ N:1
   │               │   ┌──────────────────────┐   ┌──────┴───────────────┐
   │               │   │ survey_periods       │   │ questionnaire_versions│
   │               │   │──────────────────────│   │──────────────────────│
   │               │   │ id               PK  │◄──│ id               PK  │
   │               │   │ code             UQ  │   │ questionnaire_id FK  │
   │               │   │ status               │   │ version         UQ(q,v)
   │               │   │ starts_at / ends_at  │   │ status               │
   │               │   │ questionnaire_ver FK │   │ published_at/by      │
   │               │   └──────┬───────────────┘   └──────┬───────────────┘
   │               │          │ 1                        │ N:1
   │               │          │ N                         │
   │               │   ┌──────┴───────────────┐   ┌──────┴───────────────┐
   │               │   │ calculation_results  │   │ questionnaires       │
   │               │   │──────────────────────│   │──────────────────────│
   │               │   │ id               PK  │   │ id               PK  │
   │               │   │ period_id       FK  │   │ code             UQ  │
   │               │   │ configuration_id FK │   │ name                  │
   │               │   │ kind                │   └──────────────────────┘
   │               │   │ value / grade       │
   │               │   │ respondent_count    │   ┌──────────────────────┐
   │               │   │ payload (JSON)      │   │ calculation_configs  │
   │               │   └─────────────────────┘   │──────────────────────│
   │               │                            │ id               PK  │
   │               │                            │ code + version   UQ  │
   │               │                            │ kind / status        │
   │               │                            │ multiplier           │
   │               │                            │ category_bounds JSON │
   │               │                            │ weights JSON         │
   │               │                            │ regulation_ref       │
   │               │                            │ validated_by/at      │
   │               │                            └──────────────────────┘
   │               │
   └──► audit_logs (user_id FK, import_batch_id FK, action, entity, metadata JSON, ip, ua)
```

## 2. Tables

| #   | Table                        | Purpose                                                | Key constraints                                                                                                  |
| --- | ---------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| 1   | `roles`                      | ADMIN / SUPERVISOR / VIEWER                            | `name` unique                                                                                                    |
| 2   | `users`                      | Administrators                                         | `username` unique, `email` unique, FK → roles (RESTRICT)                                                         |
| 3   | `questionnaires`             | Instrument identity (e.g. "PTSP 2026")                 | `code` unique                                                                                                    |
| 4   | `questionnaire_versions`     | Immutable published snapshots                          | UNIQUE(`questionnaire_id`,`version`)                                                                             |
| 5   | `questionnaire_elements`     | Elements/groups (9 official slots or custom)           | UNIQUE(`questionnaire_version_id`,`code`)                                                                        |
| 6   | `questions`                  | Question text, type, **direction**, required, archived | UNIQUE(`element_id`,`code`)                                                                                      |
| 7   | `answer_options`             | Option label + **raw score** (pre-direction)           | UNIQUE(`question_id`,`label`)                                                                                    |
| 8   | `survey_periods`             | Periods with single-active policy                      | `code` unique, index (`status`,`starts_at`,`ends_at`)                                                            |
| 9   | `responses`                  | One submission                                         | **`submission_ref` unique (opaque)**, index (`period_id`,`submitted_at`), index (`fingerprint_hash`,`period_id`) |
| 10  | `response_answers`           | Answer per question                                    | UNIQUE(`response_id`,`question_id`), `raw_value` verbatim, `score`+`direction` snapshots                         |
| 11  | `calculation_configurations` | Versioned methodology (multiplier, bounds, weights)    | UNIQUE(`code`,`version`)                                                                                         |
| 12  | `calculation_results`        | Stored outputs, reproducible                           | UNIQUE(`period_id`,`configuration_id`,`kind`)                                                                    |
| 13  | `import_batches`             | Excel import batches + rollback                        | `file_hash`, `status`, JSON `report`                                                                             |
| 14  | `audit_logs`                 | All administrative actions                             | indexes on (`user_id`,`created_at`), (`action`,`created_at`)                                                     |

## 3. Design decisions

1. **Version immutability.** `questionnaire_versions` rows are frozen once `PUBLISHED`; questions/options belong to a version, never to the questionnaire directly. Editing creates a new version → historical responses stay reproducible.
2. **Score snapshots.** `response_answers.score` and `.direction` are written at submission/import time. Changing a question's direction later never rewrites past rows.
3. **`raw_value` is sacred.** The original spreadsheet string ("Sangat Puas", the verbatim question text) is stored untouched; `score` is derived and nullable.
4. **Negative wording is explicit.** `questions.direction ∈ {POSITIVE, NEGATIVE}` — Q3 ("Berbelit-Belit?") gets `NEGATIVE` only after explicit admin validation, never inferred.
5. **No personal data.** `responses` holds no name/NIK/email/phone. Public reference = random `submission_ref`. `fingerprint_hash` = SHA-256 of answers+period (dedupe only, not reversible to identity).
6. **Calculation separation.** `calculation_configurations` (methodology) → `calculation_results` (outputs). Three kinds: `OFFICIAL_IKM`, `INTERNAL_INDEX`, `DESCRIPTIVE` — kept apart so the UI can never confuse them.
7. **Import safety.** `import_batches` records file hash, per-sheet row counts, duplicates skipped, and a JSON `report`; `responses.import_batch_id` enables **transactional rollback** of a whole batch.
8. **Single active period.** Enforced in a transaction (app layer) — `status='ACTIVE'` uniqueness is not expressible as a plain unique index.

## 4. Not included (deliberately)

- No respondent demographics/identity tables (privacy).
- No `roles` permission matrix table — 3 fixed roles, checked in code (avoid over-engineering).
- No soft-delete columns — archival is modeled with `is_archived` / `status` enums where it matters.
- No separate `elements` table shared across versions — elements belong to a version (immutability).

## 5. Migration policy

- First migration: `prisma migrate dev --name init` against local dev DB `skm_man1` **only after explicit approval of this ERD**.
- Production: `prisma migrate deploy` (never `migrate dev`), always preceded by a backup.
- No destructive migration (`migrate reset`, manual `DROP`) without explicit approval.
