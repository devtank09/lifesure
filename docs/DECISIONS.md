# Architecture Decision Records

Format: **Context → Decision → Consequences**. Add new ADRs at the bottom. Don't edit accepted ones. Supersede them with a new ADR.

---

### ADR-001: Seven deployable units
**Context:** This is a learning project. Too many services add operational noise, and too few hide the lessons.
**Decision:** API Gateway + 6 domain services (User, Product & Quote, Policy, Payment, Claims, Notification).
Underwriting lives inside Policy, documents are a shared library, and admin is a role.
**Consequences:** Policy is the largest service. It could later be split into Application/Underwriting and Policy.

### ADR-002: JavaScript (ES modules) instead of TypeScript
**Context:** The user chose React + Node.js and wants to focus on microservice concepts.
**Decision:** Plain JavaScript with ESM. Zod provides runtime validation, and JSDoc can be used for editor hints where useful.
**Consequences:** Less compile-time safety. Mitigated by Zod at every boundary and unit tests. Can be migrated to TS later.

### ADR-003: Express 5
**Context:** The options were Express, Fastify and NestJS.
**Decision:** Express 5. It is the most learning material, it's minimal, and it has native async error handling.
**Consequences:** Structure is by convention (CODING_STANDARDS.md), not enforced by a framework.

### ADR-004: PostgreSQL + MongoDB, database per service
**Context:** Policies, payments and claims need transactions. Products and quotes differ in shape per insurance type.
**Decision:** PostgreSQL (Prisma) for User, Policy, Payment and Claims. MongoDB (Mongoose) for Product & Quote and Notification.
Type-specific policy data goes in `jsonb`.
**Consequences:** Two DB technologies to learn and run. No cross-service joins, so data is denormalized where needed.

### ADR-005: Messaging abstraction: RabbitMQ locally, Azure Service Bus in Azure. *Superseded by ADR-016*
**Context:** RabbitMQ is easy to run locally. Service Bus is the managed Azure option.
**Decision:** `@lifesure/messaging` exposes `publish`/`subscribe`. The provider is chosen by `MESSAGING_PROVIDER`.
Topic/subscription semantics on both (exchange + bound queues ≈ topic + subscriptions).
**Consequences:** Feature use is limited to the common subset (no sessions or scheduled messages).

### ADR-006: JWT verified at the gateway, trusted headers inside
**Context:** Every service needs the user's identity.
**Decision:** The gateway verifies the JWT and forwards the `x-user-*` headers. Services trust them. Services are not publicly reachable
(internal ingress in Azure). `/internal/*` additionally requires `x-internal-key`.
**Consequences:** Simple, but it relies on network isolation. Stretch goal: services re-verify the JWT (defence in depth).

### ADR-007: Azure Container Apps instead of AKS. *Superseded by ADR-015*
**Context:** The goal is to learn cloud deployment of microservices without running Kubernetes.
**Decision:** Azure Container Apps (internal/external ingress, scale-to-zero, managed identity, Jobs).
**Consequences:** Less control than AKS, but much lower ops burden and cost.

### ADR-008: Mock payment gateway
**Decision:** The Payment Service simulates payments with deterministic test values. No external provider.
**Consequences:** No webhooks or 3-D Secure. The payment flow is still modelled realistically (create → checkout → confirm → event,
idempotency keys, server-side amounts), so a real gateway (Stripe/Razorpay test mode) could replace it.

### ADR-009: Choreography-based saga for policy purchase
**Context:** Buying spans Policy and Payment.
**Decision:** Services react to events (`payment.succeeded` → issue policy). There is no central orchestrator.
**Consequences:** Easy to extend, but harder to see the whole flow. ARCHITECTURE.md §6 documents it explicitly.

### ADR-010: Illustrative premium rules stored as product data
**Decision:** Rate tables live in the product document. The calculator logic is in code, one module per insurance type.
**Consequences:** Rates can be changed by an admin. A new formula *shape* needs code.

### ADR-011: npm workspaces monorepo
**Decision:** One repo with `frontend`, `gateway`, `services/*` and `packages/*` as workspaces.
**Consequences:** Easy code sharing and a single CI pipeline. Each service still builds its own image.

### ADR-012: Mock KYC with auto-verification
**Decision:** Uploading an ID proof and an address proof sets KYC to `VERIFIED`. An admin can reject.
**Consequences:** The buy flow isn't blocked on manual work. The KYC gate still exists in underwriting.

### ADR-013: Publish after commit (no outbox yet)
**Context:** A transactional outbox guarantees event delivery but adds complexity.
**Decision:** Publish right after a successful commit, and log failures loudly.
**Consequences:** A crash between commit and publish can lose an event. Implementing an outbox is a Phase 7 stretch goal.

### ADR-014: Document downloads streamed through the owning service
**Decision:** No SAS URLs. Services check ownership and stream from Blob.
**Consequences:** Slightly more load on the services, but simpler security and no storage CORS setup.

### ADR-015: Deploy to a single Azure VM with Docker Compose
**Context:** The user wants to deploy to an Azure VM they create themselves, instead of managed PaaS services.
**Decision:** One Ubuntu VM runs the same `docker-compose.yml` used locally (profiles `infra` + `apps`). A `web` container
(Caddy) is the only public entry point (80/443). It serves the React build, reverse-proxies `/api` to the gateway and
obtains TLS certificates automatically. Infra ports bind to `127.0.0.1` only.
**Consequences:** Identical local and cloud setups. Cheap and easy to understand. It is a single point of failure with no
autoscaling, and you are responsible for backups and OS patching (see DEPLOYMENT_AZURE.md). Managed databases/storage can be
adopted later by changing connection strings.

### ADR-016: RabbitMQ everywhere
**Context:** With the VM deployment there is no need for Azure Service Bus.
**Decision:** `@lifesure/messaging` implements RabbitMQ only. The `publish`/`subscribe` abstraction stays, so another
provider could be added later.
**Consequences:** Simpler package and one broker to learn.

### ADR-017: Pin well-known major versions
**Context:** Several libraries shipped new major versions very recently (Prisma 7/8, React Router 8, MUI 9, Vite 8,
http-proxy-middleware 4, amqplib 2).
**Decision:** Pin the previous, widely documented majors: Prisma 6, React Router 7, MUI 7, Vite 7, http-proxy-middleware 3,
amqplib 0.10, ESLint 9, Mongoose 8, Vitest 3. Express 5, Zod 4 and React 19 are current.
**Consequences:** Plenty of tutorials/answers match the code. Upgrades are a deliberate later task.
`npm audit` reports high-severity advisories in Prisma 6's CLI config loader (`effect`, `deepmerge-ts`). They are only
reachable when the CLI parses local config, not at request time, so they are accepted until the Prisma 7 upgrade.
npm 11 blocks dependency install scripts by default, so the root `package.json` `allowScripts` approves esbuild and Prisma.

### ADR-018: Single origin for browser traffic
**Decision:** In every environment the browser talks to one origin: the Vite dev proxy locally, Caddy in Docker/VM.
`/api/*` is forwarded to the gateway.
**Consequences:** No CORS in practice, and the refresh cookie can be `SameSite=Lax` and scoped to `/api/auth`.

### ADR-019: Vitest instead of Jest for backend tests
**Context:** The backend uses native ES modules. Jest needs experimental flags for ESM.
**Decision:** Vitest (Jest-compatible API) for backend and frontend tests, with Supertest for HTTP tests.
**Consequences:** One test runner across the repo.

### ADR-020: Simplifications made while building phases 3–6
**Context:** Phases 3–6 were built in one session under time pressure.
**Decision / known deviations from the docs:**
- Notification templates live in `services/notification-service/src/templates/index.js` (Handlebars strings), not `.hbs` files.
  `application.approved` also sends a (mock) SMS.
- Health declaration `HOSPITALIZED_LAST_2_YEARS` is one boolean for the whole application, not per member.
- Renewal re-pricing reuses the quote calculators, so entry-age limits (health 65, PA 70) still apply at renewal; a rider
  that is no longer allowed at renewal drops all riders.
- Policy PDFs print amounts as "Rs." (the built-in PDF fonts have no ₹ glyph).
- A payment that is no longer payable at confirm time is marked FAILED (not rejected).
- TEMPORARY_DISABILITY claims are capped at 100 weeks × 1% of SI (= SI) without a per-week calculation.
- The policy row is committed before its PDF is generated, so the document can be "not available yet" for a moment.
- Staff file on-behalf claims by policy id (UUID), not policy number. The admin products page only toggles activation.
**Consequences:** All are documented here; none blocks the end-to-end flows.

### ADR-021: No secrets in the repository
**Context:** A pre-commit security review found that committed templates and docker-compose defaults contained working
credentials (`lifesure` database/RabbitMQ passwords, a `dev-only-…` JWT secret, `dev-internal-key`). Forgetting to change them on a
public VM would let anyone forge admin tokens.
**Decision:** `.env.example` ships with **empty** secrets; docker-compose uses `${VAR:?…}` so it refuses to start without them.
`npm run env:init` generates random secrets locally and fills `{{PLACEHOLDER}}`s in the service templates. Other hardening from the
same review: constant-time-ish login (bcrypt always runs), CSP and other security headers in Caddy, job trigger off by default,
nodemailer 10 / node-cron 4 (fixed advisories).
**Consequences:** Nothing secret is in Git. The Azurite account key that remains in templates is Microsoft's public emulator key.

### ADR-022: Policy Q&A assistant (RAG) as an eighth deployable unit, on Azure AI Foundry + Azure AI Search
**Context:** Customers ask the same questions about cover, exclusions, waiting periods, claims and renewals. The answers are in
the policy wordings, but those are long. We want a chat assistant that answers *only* from LifeSure's documents and cites them,
and we want to learn retrieval-augmented generation (RAG) with Azure's managed AI services.
**Decision:**
- A new **Assistant Service** (`services/assistant-service`, port 4007, `/api/assistant/*`), so AI dependencies, keys, costs and
  failures stay out of the domain services. It is stateless: chat history is kept by the browser and sent with each question
  (last 6 turns). It has **no database of its own**; Azure AI Search is its data store (database per service still holds).
- **Models: Azure AI Foundry (Azure OpenAI v1 API)** with the `openai` npm SDK: a GPT chat deployment for answers and a
  `text-embedding-3-small` deployment (1536 dimensions) for embeddings. Deployment names come from env vars.
- **Vector store: Azure AI Search**, one index (`lifesure-policy-docs`) with keyword fields and an HNSW/cosine vector field.
  Queries are **hybrid** (BM25 + vector, merged by Reciprocal Rank Fusion), optionally filtered by `insuranceType`.
- **Ingestion pipeline** (`npm run ingest` or admin `POST /api/assistant/ingest`): PDF/Markdown/text files in
  `services/assistant-service/knowledge/` → text per page (`unpdf`) → section-aware chunks of ~1,000 characters with
  one-sentence overlap → embeddings → upsert with deterministic ids (`<docId>-<chunkIndex>`), then delete stale chunks.
  Re-running is idempotent. Metadata (title, insurance type, product code) comes from `knowledge/manifest.json`.
- **Grounding:** the system prompt allows only the numbered sources, requires `[n]` citations, says "not found" instead of
  guessing, and treats document text as data (prompt-injection guard). The API returns only the cited sources.
- **Optional at startup:** without the Azure settings the service still starts (so `npm run dev` works for everyone);
  `/api/assistant/*` answers 503 and `/ready` lists the missing settings.
- Per-user rate limit (10 questions/minute by default) because every question costs an embedding and a chat completion.
**Consequences:** 8 deployable units. The assistant needs internet access and paid Azure resources (AI Search Free tier works
for the demo; it allows 3 indexes and 50 MB). It cannot see the customer's own policies; personalised answers would need a
call to Policy `/internal/*` and are out of scope for now. The bundled policy wordings in `knowledge-src/` (Markdown, rendered
to PDF by `npm run docs:generate -w services/assistant-service`) restate the seed rules in BUSINESS_RULES.md and must be
updated, regenerated and re-ingested when those rules change.

### ADR-023: One .env file for the whole project
**Context:** Every app had its own `.env` (root + gateway + 7 services = 9 files), generated from `.env.example` templates with
`{{PLACEHOLDER}}` copies of the root values. Changing a password or adding a setting (e.g. the Azure keys) meant editing or
regenerating several files, and they drifted apart easily.
**Decision:** Only the root `.env` (and `.env.example`) exist. docker-compose keeps reading it and setting explicit container
values. On the host, `loadConfig()` / `loadEnv(app)` in `packages/common/src/env.js` find the repo root, load its `.env`
(never overriding variables already set) and fill in host-only values when they are empty: `localhost` service and infra
URLs, the app's `DATABASE_URL`/`MONGO_URL` (database names in `APP_DATABASES`), `NODE_ENV=development` (the file's
`NODE_ENV=production` is for containers), `SMTP_HOST=127.0.0.1` instead of `mailpit`, and the gateway's dev CORS/proxy
settings. The Prisma CLI runs through `scripts/with-env.mjs`. Inside images there is no `.env` (`.dockerignore`), so
containers see only what compose passes. `npm run env:init` creates the root `.env` and appends new keys to an existing one.
**Consequences:** One place for secrets and settings. Host defaults now live in code rather than in templates. This
supersedes the per-app template part of ADR-021; its "no secrets in the repository" rule is unchanged.
