# Roadmap

Each phase ends with a working, demoable increment. Tick boxes as you go.

## Phase 0: Foundation ✅
- [x] `.gitignore`, `.editorconfig`, Prettier, ESLint (run `git init` yourself, see README)
- [x] Root `package.json` with workspaces and scripts (`dev`, `test`, `lint`, `db:migrate`, `db:seed`, `env:init`, `infra:up`)
- [x] `docker-compose.yml` (infra + apps profiles) + `infra/docker/postgres-init.sql`
- [x] `packages/common`: logger, errors, error handler, validate, correlation id, health router, internal HTTP client
- [x] `packages/auth`: requireAuth, requireRole
- [x] `packages/messaging`: RabbitMQ publish/subscribe, retries, DLQ, idempotency hook
- [x] `packages/storage`: Blob helpers (Azurite / Azure)
- [x] Placeholder services (health only) for product-quote, policy, payment, claims, notification
- [x] Generic backend `Dockerfile`, frontend `Dockerfile` + `Caddyfile`
- [x] Fill in the "Commands" section of CLAUDE.md

## Phase 1: Auth & profile ✅
- [x] User Service: Prisma schema + migration, register/login/refresh (rotation + reuse detection)/logout, profile, family members
- [x] KYC upload with mock auto-verify, file download, admin KYC decision
- [x] Admin user APIs (list, detail, create staff, suspend)
- [x] Gateway: proxy, JWT verify, header stripping, rate limit, `/internal` block, aggregated health
- [x] Frontend: layout, AuthContext (in-memory token + refresh cookie), login/register, dashboard, profile (3 tabs)
- [x] Seed users
- [ ] Admin UI for users/KYC (moved to Phase 6)

**Verified:** 32 unit/HTTP tests pass. An end-to-end smoke test passed in dev mode and in full Docker (Caddy on port 80).

## Phase 2: Products & quotes ✅
- [x] Product & Quote Service: Mongoose models, seed catalog (auto-loaded on first start), admin product APIs
- [x] 4 calculators + shared pipeline; unit tests for every worked example in BUSINESS_RULES.md (23 tests)
- [x] Quote endpoints (calculate, save, list, get) + internal endpoints (`/internal/quotes/:id`, `/internal/premium/calculate`)
- [x] Consumer: `application.submitted` → quote `CONVERTED` (idempotent)
- [x] Frontend: product list/detail, 4 quote forms with live premium breakdown, save (with login round-trip), my quotes, quote detail
- [ ] Admin product editor UI (Phase 6)

**Verified:** worked examples reproduced through the API and in the browser; full Docker stack serves Phase 2.

> Phases 3–6 were built on 2026-12-01 and verified with `node scripts/e2e.mjs` (53/53 checks) plus a browser walkthrough.
> Known simplifications: see "Deviations" in docs/DECISIONS.md ADR-020.

## Phase 3: Applications & purchase ✅
- [ ] Policy Service: applications, nominees, declarations, underwriting rules (unit tested), admin decision
- [ ] `/internal/payables`
- [ ] Payment Service: create (idempotent), mock confirm, receipt PDF, events
- [ ] Policy Service: consume `payment.succeeded` → issue policy + PDF
- [ ] Frontend: application stepper, mock checkout, My Policies, policy detail + PDF download, admin underwriting queue

**Done when:** quote → apply → (refer → admin approve) → pay → policy PDF works for all 4 types.

## Phase 4: Notifications & lifecycle ✅
- [ ] Notification Service: consumers, templates, Mailpit email, in-app API
- [ ] Policy cron jobs + `/internal/jobs/:name/run`
- [ ] Renewal quote + renewal payment, term-life instalments, grace/lapse
- [ ] Cancellation + refund (`policy.cancelled` → Payment)
- [ ] Frontend: notification bell + page, dashboard, renew/pay premium/cancel actions

**Done when:** every customer-facing event produces an email in Mailpit and an in-app notification.

## Phase 5: Claims ✅
- [ ] Claims Service: file (incl. on behalf), documents, status machine, assignment, settlement, events
- [ ] Policy Service: consume `claim.settled`
- [ ] Frontend: customer claim flow + staff claims queue/review

**Done when:** a claim of each insurance type can go from SUBMITTED to SETTLED, with policy termination for death/theft.

## Phase 6: Admin ✅
- [ ] Users & KYC management, staff creation
- [ ] Product editing (rates/riders), activation
- [ ] Policies/payments search, manual refund, notification log, overview counts

**Done when:** an admin can operate the platform without touching the database.

## Phase 7: Hardening (partly done)
- [ ] Integration tests for every service, plus CI workflow `ci.yml`
- [ ] OpenAPI files + `/docs` per service
- [ ] Dockerfiles + `apps` compose profile (full Docker run)
- [ ] Review logging/correlation IDs; check no sensitive data appears in logs
- [ ] Stretch: transactional outbox, Playwright E2E, services re-verify JWT

**Done when:** `docker compose --profile infra --profile apps up --build` runs the whole system and CI is green.

## Phase 8: Azure VM
- [ ] Create the VM (README §4), install Docker, clone the repo, configure `.env`
- [ ] `docker compose --profile infra --profile apps up -d --build` on the VM
- [ ] DNS name label + HTTPS via Caddy, `COOKIE_SECURE=true`
- [ ] Backups (pg_dump/mongodump cron or Azure Backup)
- [ ] Optional: GitHub Actions deploy over SSH, real SMTP provider
- [ ] Post-deploy checklist in DEPLOYMENT_AZURE.md

**Done when:** the full purchase and claim flows work on the VM's public URL over HTTPS.

## Phase 9: Policy Q&A assistant (RAG) (in progress, ADR-022)
- [x] Assistant Service: config (Azure optional at startup), health/ready, gateway route `/api/assistant`, compose service
- [x] Three illustrative policy wordings (Health, Term Life, Motor) as Markdown sources rendered to PDF
- [x] Ingestion pipeline: extract (unpdf) → section-aware chunks → Foundry embeddings → Azure AI Search (hybrid index)
- [x] Q&A: hybrid retrieval → grounded prompt with numbered sources → Foundry chat → cited answer; per-user rate limit
- [x] Frontend `/app/assistant` ("Ask AI") with citations, product filter, admin re-ingest
- [x] Tests: chunker, prompt, HTTP routes with in-memory Azure fakes (19)
- [ ] Provision Azure AI Foundry + Azure AI Search, fill the `AZURE_*` settings, run `npm run ingest`
- [ ] Live check: ask the suggested questions and verify answers and citations against the PDFs
- [ ] Stretch: a Personal Accident wording, an evaluation set of question/expected-source pairs, semantic ranker,
      streaming answers, personalised answers using the customer's own policy (Policy `/internal/*`)

**Done when:** a logged-in customer gets correct, cited answers for each product, and "not found" for questions the documents
do not cover.
