# README — Sistem Survei Kepuasan Masyarakat (SKM) MAN 1 Palembang

Production application: <https://skm.man1palembang.sch.id>
Institutional website: <https://man1palembang.sch.id>

## Stack

| Layer    | Technology                                                                                                        |
| -------- | ----------------------------------------------------------------------------------------------------------------- |
| Frontend | React 19 · Vite · Tailwind CSS v4 · React Router 7 · TanStack Query 5 · React Hook Form · Zod · Recharts · Lucide |
| Backend  | Node.js 24 · Fastify 5 · Prisma 6 · Zod · Pino · Argon2id · ExcelJS                                               |
| Database | MySQL 8 (production) / MariaDB 10.11 (local development)                                                          |
| Infra    | Linux VPS · Nginx · systemd · HTTPS · npm workspaces                                                              |

Modular monolith. No Docker. No microservices.

## Repository layout

```
apps/web/          React SPA (public site + admin panel + embeddable dashboard)
apps/api/          Fastify REST API (/api/v1) + Prisma schema/migrations
packages/shared/   Zod schemas & constants shared by web and api
docs/              architecture · erd · api · security · methodology · deployment
scripts/           operational helpers (backup, deploy)
```

## Getting started (development)

```bash
npm install                     # install workspace dependencies
cp .env.example apps/api/.env   # then edit credentials
npm run db:generate             # generate Prisma client
npm run db:migrate              # apply migrations (dev only)
npm run db:seed                 # seed roles + admin user
npm run dev                     # web (5173) + api (3000) concurrently
```

- Web: <http://127.0.0.1:5173>
- API: <http://127.0.0.1:3000/api/v1> · docs at `/docs` · health `/health` · readiness `/ready`

## Scripts

| Command              | Description                        |
| -------------------- | ---------------------------------- |
| `npm run dev`        | run web + api with watch           |
| `npm run build`      | build shared → web → api           |
| `npm run lint`       | ESLint across workspaces           |
| `npm run test`       | Vitest across workspaces           |
| `npm run format`     | Prettier write                     |
| `npm run db:migrate` | Prisma migrate dev (local)         |
| `npm run db:deploy`  | Prisma migrate deploy (production) |

## Documentation

- [Architecture](docs/architecture.md)
- [Database ERD](docs/erd.md)
- [API design](docs/api.md)
- [Security strategy](docs/security.md)
- [Calculation methodology (pending regulations)](docs/methodology.md)
- Deployment guide — _Phase 10_
- WordPress integration — _Phase 9_

## Status

Phased delivery. See [docs/roadmap.md](docs/roadmap.md) for current phase and open items.
