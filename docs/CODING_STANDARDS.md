# Coding Standards

## 1. Repository layout (npm workspaces monorepo)
```
lifesure/
├── frontend/
├── gateway/
├── services/
│   ├── user-service/
│   ├── product-quote-service/
│   ├── policy-service/
│   ├── payment-service/
│   ├── claims-service/
│   └── notification-service/
├── packages/
│   ├── common/        # @lifesure/common
│   ├── auth/          # @lifesure/auth
│   ├── messaging/     # @lifesure/messaging
│   └── storage/       # @lifesure/storage
├── infra/
│   ├── docker/        # postgres init script (creates the 4 databases)
│   └── vm/            # helper scripts for the Azure VM (Phase 8)
├── docs/
├── docker-compose.yml
├── package.json       # workspaces + root scripts
├── .editorconfig  .gitignore  .prettierrc  eslint.config.js
└── .github/workflows/
```

## 2. Service layout
```
services/<name>/
├── src/
│   ├── index.js          # bootstrap: config → db → broker → consumers → listen
│   ├── app.js            # builds the Express app (exported for tests; no listen)
│   ├── config.js         # Zod-validated env
│   ├── routes/           # <resource>.routes.js: paths + middleware chain only
│   ├── controllers/      # <resource>.controller.js: HTTP in/out, no business logic
│   ├── services/         # <resource>.service.js: business logic, DB access, publishing
│   ├── validators/       # <resource>.schemas.js: Zod schemas
│   ├── events/           # consumers.js (subscribe), handlers/<event>.js
│   ├── jobs/             # cron jobs (policy-service)
│   ├── calculators/      # product-quote-service only
│   ├── templates/        # notification-service only
│   └── lib/              # db client, helpers
├── prisma/               # schema.prisma, migrations/, seed.js   (Postgres services)
├── tests/
│   ├── unit/             # pure logic (calculators, underwriting, state machines)
│   └── integration/      # Supertest against app.js with a test DB
├── Dockerfile
├── package.json
└── (no .env here: every app reads the root .env, ADR-023)
```
Request flow: **route → validate middleware → controller → service → Prisma/Mongoose**.

## 3. Language & style
- Node.js **24 LTS**, ES modules (`"type": "module"`), `async/await` only (no callbacks, no `.then` chains).
- ESLint (recommended rules) + Prettier: 2 spaces, single quotes, semicolons, width 110.
- No `console.log` in services. Use the logger.
- Pure functions for business rules (calculators, underwriting, refund, state transitions), so they are trivial to unit test.

## 4. Naming
| Thing | Convention | Example |
|---|---|---|
| Files | kebab-case + role suffix | `policy.service.js`, `motor.calculator.js` |
| Variables/functions | camelCase | `calculatePremium` |
| Classes | PascalCase | `NotFoundError` |
| Constants & enums | UPPER_SNAKE | `TERM_LIFE`, `FREE_LOOK_DAYS` |
| DB tables/columns | snake_case | `policy_applications.final_premium` |
| JSON fields (API, events) | camelCase | `finalPremium` |
| Events | lower.dot.case | `payment.succeeded` |
| Env vars | UPPER_SNAKE | `POLICY_SERVICE_URL` |
| URLs | plural kebab-case nouns, actions as sub-resources | `/api/applications/:id/submit` |

## 5. Errors
- Throw typed errors from `@lifesure/common`: `ValidationError(400)`, `UnauthenticatedError(401)`, `ForbiddenError(403)`,
  `NotFoundError(404)`, `ConflictError(409)`, `BusinessRuleError(422, code)`, `UpstreamError(502)`.
- One error-handler middleware per service formats the response defined in API_SPEC.md. Unknown errors → 500, logged with a stack trace,
  generic message returned.
- Express 5 forwards rejected promises to the error handler automatically, so there is no need for `asyncHandler` wrappers.

## 6. Validation
- Every body, query and params object goes through `validate({ body, query, params })` with Zod schemas.
- Status transitions are validated by a single `assertTransition(from, to)` function per state machine.

## 7. Logging
`pino` JSON logs with base fields `{service, env}` and per-request `{correlationId, userId, method, path, status, durationMs}`.
Never log passwords, tokens, full card numbers, CVV or bank account numbers.

## 8. Database
- **Prisma 6:** each service generates its client into `src/generated/prisma` (git-ignored) so services never clash in the
  hoisted `node_modules`. Migrations are committed (`npm run db:migrate:dev -- --name <change>`). Never edit an applied migration.
  Containers run `prisma migrate deploy` on start.
- Use transactions (`prisma.$transaction`) when several rows must change together, and publish events after the transaction.
- **Mongoose:** define schemas with `timestamps: true`, explicit indexes and `strict: true`.
- Seed scripts are idempotent (upsert).

## 9. Testing
| Level | Tool | What |
|---|---|---|
| Unit | Vitest | Calculators (every worked example in BUSINESS_RULES.md is a test case), underwriting rules, refund rules, state machines |
| Integration | Vitest + Supertest | Each endpoint's happy path + main error cases, against real Postgres/Mongo containers (`docker compose` test DBs) |
| Contract-ish | Vitest | Event payload shape tests in producers (snapshot of `data`) |
| Frontend | Vitest + RTL | Forms, guards, key pages |
| E2E (stretch) | Playwright | Buy a policy end-to-end |

Target: business-rule modules at ~100% coverage. Elsewhere, cover what matters.

## 10. Git
- Branches: `main` (always deployable), `feature/<phase>-<short-desc>`, `fix/<desc>`.
- Commits follow **Conventional Commits**, with the scope as the service name: `feat(policy): add underwriting rules`.
- Docs change in the same PR as the behaviour they describe.
- Never commit `.env` files. Commit `.env.example` with safe defaults.

## 11. Docker
- One generic root `Dockerfile` builds any backend app (`--build-arg APP_DIR=services/user-service`) on `node:24-alpine`,
  runs as the non-root `node` user and has a `HEALTHCHECK` on `/health`.
- The frontend has its own `frontend/Dockerfile` (Vite build → Caddy).
- Build from the repo root context so `packages/*` are available.
