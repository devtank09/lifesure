# Local Setup

The step-by-step guide is in the root [README.md](../README.md#3-run-locally). This page has the reference details.

## Prerequisites
- Node.js 24 LTS and npm
- Docker Desktop (with Compose v2)
- Git
- Optional: VS Code, Azure Storage Explorer (to browse Azurite), a REST client (Bruno/Postman/Thunder Client)

## Infrastructure containers (`docker-compose.yml`, profile `infra`)

| Container | Image | Ports | Purpose |
|---|---|---|---|
| `postgres` | `postgres:17-alpine` | 5432 (`POSTGRES_HOST_PORT`) | Databases `lifesure_users`, `lifesure_policies`, `lifesure_payments`, `lifesure_claims` (created by `infra/docker/postgres-init.sql`) |
| `mongo` | `mongo:8` | 27017 | Databases `lifesure_products`, `lifesure_notifications` |
| `rabbitmq` | `rabbitmq:4-management-alpine` | 5672, 15672 | Broker + UI (user `lifesure`, password `RABBITMQ_PASSWORD` from the root `.env`) |
| `azurite` | `mcr.microsoft.com/azure-storage/azurite` | 10000 | Blob storage emulator |
| `mailpit` | `axllent/mailpit` | 1025, 8025 | Catches all emails, web UI |

App containers (gateway + 7 services + frontend) are in profile `apps`.

## Two ways to run

### A. Dev mode (recommended while coding): infra in Docker, apps on the host with hot reload
```bash
npm install                          # installs all workspaces (+ generates Prisma clients)
npm run env:init                     # creates the single root .env (random secrets)
npm run infra:up                     # postgres, mongo, rabbitmq, azurite, mailpit
npm run db:migrate                   # prisma migrate deploy for the Postgres services
npm run db:seed                      # demo users + product catalog
npm run dev                          # gateway + 7 services (node --watch) + Vite, in one terminal
```
Open http://localhost:5173. Stop with Ctrl+C.

### B. Full Docker (exactly what the Azure VM runs)
```bash
docker compose --profile infra --profile apps up -d --build
docker compose exec user-service npm run db:seed
```
Open http://localhost (port 80). Migrations run automatically when the containers start.

## Useful URLs
| What | URL |
|---|---|
| Frontend (dev mode) | http://localhost:5173 |
| Frontend (full Docker) | http://localhost |
| API Gateway | http://localhost:8080/api |
| Gateway aggregated health | http://localhost:8080/health (also `/api/health` through Vite/Caddy) |
| RabbitMQ UI | http://localhost:15672 |
| Mailpit (emails) | http://localhost:8025 |
| Service Swagger (Phase 7) | http://localhost:400X/docs |

## Seed data
| User | Password | Role | Notes |
|---|---|---|---|
| `admin@lifesure.local` | `Admin@12345` | ADMIN | |
| `officer@lifesure.local` | `Officer@12345` | CLAIMS_OFFICER | |
| `customer@lifesure.local` | `Customer@12345` | CUSTOMER | KYC already VERIFIED, 2 family members |

Products: one per insurance type (see DATA_MODEL.md §2).

## Mock payment test values
| Method | Success | Failure |
|---|---|---|
| Card | `4242 4242 4242 4242`, any future expiry, any CVV | `4000 0000 0000 0000` |
| UPI | `demo@okbank` | `fail@mock` |
| Net banking | `HDFC`, `SBI`, ... | `FAILBANK` |

## Env file
The project has **one** env file: the root `.env` (ADR-023). `npm run env:init` creates it from `.env.example` with random
secrets; on an existing `.env` it only appends settings that were added to `.env.example` later. It never overwrites values.
- **Docker Compose** reads it and passes explicit values (container host names) to each container.
- **Apps on the host** (`npm run dev`, `db:migrate`, `db:seed`, `npm run ingest`, tests) load it through
  `packages/common/src/env.js`, which fills in what differs on the host: `localhost` URLs for the services and infra, each
  app's own `DATABASE_URL`/`MONGO_URL` (built from `POSTGRES_*`/`POSTGRES_HOST_PORT`), `NODE_ENV=development`, and
  `SMTP_HOST=127.0.0.1` instead of `mailpit`. A variable already set in the shell always wins.
- The Prisma CLI is run through `scripts/with-env.mjs` (see the `db:migrate` scripts) so it gets the same `DATABASE_URL`.

## Testing scheduled jobs locally
The Policy Service exposes `POST /internal/jobs/:jobName/run` (internal key required, only when `ALLOW_JOB_TRIGGER=true`). It lets you trigger
`renewal-reminders`, `premium-due`, `lapse-check`, `expire-policies` and `expire-applications` without waiting for cron.

## Troubleshooting
- **Port 5432 in use** (a locally installed PostgreSQL): set `POSTGRES_HOST_PORT=5433` in the root `.env` (every
  app builds its `DATABASE_URL` with it), then `npm run infra:up`.
- **Changed a password in the root `.env` after the first start?** PostgreSQL/RabbitMQ keep the password from when their
  volume was created. Either change it back, or reset local data with `docker compose --profile infra down -v`.
- **Ports 4001–4007/8080/5173 still busy after stopping `npm run dev`:** a node process survived. Close the terminal, or find
  it with `netstat -ano | findstr :8080` and end it in Task Manager.
- **`npm install` warns about install scripts:** npm 11 blocks them unless they are approved in `allowScripts` (root `package.json`).
- **Events not arriving:** check the bindings and queue depths in the RabbitMQ UI, and look for messages in a `*.dlq` queue.
- **Emails missing:** open Mailpit at :8025.
