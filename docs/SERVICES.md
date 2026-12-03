# Services

## Port map (local)

| Component | Port | Notes |
|---|---|---|
| Frontend (Vite) | 5173 | |
| API Gateway | 8080 | The only port the browser talks to |
| User Service | 4001 | |
| Product & Quote Service | 4002 | |
| Policy Service | 4003 | |
| Payment Service | 4004 | |
| Claims Service | 4005 | |
| Notification Service | 4006 | |
| Assistant Service | 4007 | Policy Q&A (RAG); needs Azure AI Foundry + Azure AI Search |
| PostgreSQL | 5432 | |
| MongoDB | 27017 | |
| RabbitMQ | 5672 / 15672 (UI) | |
| Azurite (Blob) | 10000 | |
| Mailpit | 1025 (SMTP) / 8025 (UI) | |

## Common environment variables (all services)

| Variable | Example | Notes |
|---|---|---|
| `NODE_ENV` | `development` | |
| `PORT` | `4003` | |
| `SERVICE_NAME` | `policy-service` | Used in logs and event `source` |
| `LOG_LEVEL` | `info` | |
| `INTERNAL_API_KEY` | random, e.g. `openssl rand -hex 24` | Required on `/internal/*` calls |
| `RABBITMQ_URL` | `amqp://lifesure:lifesure@localhost:5672` | |
| `BLOB_CONNECTION_STRING` | Azurite dev string | services that store files |

There is **one** `.env` file, at the repository root (ADR-023). Docker Compose passes its values to the containers; on the host,
`loadConfig()` (`packages/common/src/env.js`) loads it and derives the host-only values (localhost URLs, the app's database).
Each service validates its env at startup with Zod (`src/config.js`) and exits if anything is missing.

---

## 1. API Gateway (`gateway/`)

**Responsibility:** the single public entry point.

- Proxies `/api/*` to services (`http-proxy-middleware`).
- Verifies the JWT on non-public routes. Strips incoming `x-user-*` headers and sets them from the token.
- Blocks `/internal/*` (returns 404).
- Sets/propagates `x-correlation-id`.
- `helmet`, CORS (`CORS_ORIGIN`), rate limit on `/api/auth/*` (20 req/min/IP).
- `GET /health` and `GET /api/health` report the aggregated health of all services.

**Routing table**

| Path prefix | Target |
|---|---|
| `/api/auth`, `/api/users` | User Service |
| `/api/products`, `/api/quotes` | Product & Quote Service |
| `/api/applications`, `/api/policies` | Policy Service |
| `/api/payments` | Payment Service |
| `/api/claims` | Claims Service |
| `/api/notifications` | Notification Service |
| `/api/assistant` | Assistant Service |

**Public (no JWT) routes:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`,
`GET /api/products*`, `POST /api/quotes/calculate`.

**Env:** `JWT_ACCESS_SECRET`, `CORS_ORIGIN`, `USER_SERVICE_URL`, `PRODUCT_SERVICE_URL`, `POLICY_SERVICE_URL`,
`PAYMENT_SERVICE_URL`, `CLAIMS_SERVICE_URL`, `NOTIFICATION_SERVICE_URL`, `ASSISTANT_SERVICE_URL` (default `http://localhost:4007`).

---

## 2. User Service (`services/user-service/`)

**Responsibility:** identity and customer profile.

- Register, log in, refresh, log out. bcrypt password hashing. Issues JWT access and refresh tokens.
- Customer profile (personal details, address, occupation, income).
- Family members (used for health quotes).
- **KYC (mock):** the customer uploads `ID_PROOF` and `ADDRESS_PROOF`. Once both exist, the status automatically becomes
  `VERIFIED` (mock verification). An admin can reject KYC, which sets it to `REJECTED` and requires a re-upload.
- Admin: list users, create staff users (`CLAIMS_OFFICER`, `ADMIN`), suspend users, override KYC.

**DB:** PostgreSQL `lifesure_users` (Prisma).
**Blob:** `kyc-documents`.
**Publishes:** `user.registered`, `user.kyc_status_changed`.
**Consumes:** none.
**Env:** `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL=15m`, `JWT_REFRESH_TTL=7d`, `COOKIE_SECURE`.

---

## 3. Product & Quote Service (`services/product-quote-service/`)

**Responsibility:** what can be sold and how much it costs.

- Product catalog: one or more products per insurance type, with riders/add-ons, eligibility and options.
- **Premium calculator engine:** one calculator module per type, all with the same interface:
  ```js
  // calculators/<type>.calculator.js
  export const inputSchema;                                  // Zod shape of the input (-> 400)
  export function eligibilityReasons(input, product, asOf)   // string[] (-> 422 NOT_ELIGIBLE)
  export function calculateBase(input, product, asOf)        // { basePremium, sumInsured, loadings, discounts, breakdown, riderContext, derived }
  ```
  `calculators/index.js` (`calculateQuote`) runs the shared pipeline: input → eligibility → base → riders (generic pricing
  methods + constraints) → net → tax → total → instalment. Rate tables come from the product document.
  The formulas are in [BUSINESS_RULES.md](BUSINESS_RULES.md); every worked example there is a unit test.
- **Catalog seeding:** on startup, if the `products` collection is empty, the 4 seed products are loaded
  (`src/seed/products.data.js`). `npm run db:seed` resets them to the seed values (and bumps their version).
- Quotes: guests (and staff) can calculate without saving. Customers can save quotes, which are valid for 30 days
  (`QUOTE_VALIDITY_DAYS`). Expired quotes are marked lazily when read.
- Admin: create/update products and toggle them active/inactive.

**DB:** MongoDB `lifesure_products` (Mongoose).
**Publishes:** none.
**Consumes:** `application.submitted` → mark the quote `CONVERTED`.
**Env:** `MONGO_URL`, `RABBITMQ_URL`, `INTERNAL_API_KEY`, `QUOTE_VALIDITY_DAYS=30`.

---

## 4. Policy Service (`services/policy-service/`)

**Responsibility:** the policy lifecycle.

- Applications: created from a saved quote. The premium is **locked** from the quote. The customer fills in proposer details,
  insured details, nominees and declarations, then submits.
- **Underwriting** (synchronous on submit): auto-approve, refer to an admin, or decline (see BUSINESS_RULES.md §6).
  An admin decides on referred applications and may add a premium loading.
- Issues the policy when `payment.succeeded` arrives (purpose `NEW_POLICY`). Generates the policy PDF (`pdfkit`) and stores it in Blob.
- Renewals (annual products), instalment tracking (term life), free-look cancellation, nominee endorsement.
- Applies settled claims (`claim.settled`): tracks the claimed total and terminates the policy on death/theft claims.
- Runs the scheduled jobs (see ARCHITECTURE.md §6.3).
- Provides `/internal/payables`, the **only** source of truth for how much a customer must pay.

**DB:** PostgreSQL `lifesure_policies` (Prisma).
**Blob:** `policy-documents`.
**Calls:** Product & Quote (`/internal/quotes/:id`, `/internal/premium/calculate`), User (`/internal/users/:id`).
**Publishes:** `application.submitted`, `application.approved`, `application.referred`, `application.rejected`,
`policy.issued`, `policy.renewed`, `policy.cancelled`, `policy.renewal_due`, `policy.premium_due`, `policy.lapsed`, `policy.expired`.
**Consumes:** `payment.succeeded`, `claim.settled`.
**Env:** `DATABASE_URL`, `PRODUCT_SERVICE_URL`, `USER_SERVICE_URL`, `CRON_ENABLED=true`, `FREE_LOOK_DAYS=15`.

---

## 5. Payment Service (`services/payment-service/`)

**Responsibility:** taking money (mock) and giving it back.

- Create a payment for a purpose: `NEW_POLICY` (applicationId), `RENEWAL` (policyId) or `PREMIUM` (term-life instalment, policyId).
  The amount always comes from Policy `/internal/payables`, never from the client.
- Requires an `Idempotency-Key` header on create. A repeated key returns the same payment.
- **Mock gateway** (no external calls):
  - `POST /api/payments/:id/confirm` with a method and fake details simulates processing (~1s delay).
  - **Test values:**

    | Method | Succeeds | Fails |
    |---|---|---|
    | `CARD` | any 16-digit number not ending in `0000` | number ending in `0000` → "Card declined" |
    | `UPI` | any `name@bank` | `fail@mock` → "UPI transaction failed" |
    | `NETBANKING` | any bank code | bank code `FAILBANK` → "Bank unavailable" |

  - Only the last 4 digits of a card are stored. A fake `gatewayTxnId` (`MOCK-<uuid>`) is generated.
- Generates a PDF receipt on success (stored in Blob `receipts`).
- Refunds: automatic on `policy.cancelled` when `refundAmount > 0`. Admins can also refund manually.

**DB:** PostgreSQL `lifesure_payments` (Prisma).
**Blob:** `receipts`.
**Calls:** Policy (`/internal/payables`).
**Publishes:** `payment.succeeded`, `payment.failed`, `payment.refunded`.
**Consumes:** `policy.cancelled`.
**Env:** `DATABASE_URL`, `POLICY_SERVICE_URL`, `MOCK_GATEWAY_DELAY_MS=1000`.

---

## 6. Claims Service (`services/claims-service/`)

**Responsibility:** the claim lifecycle.

- The customer files a claim against their own active policy and uploads documents.
- Death claims (term life, accidental death) are filed by a `CLAIMS_OFFICER`/`ADMIN` **on behalf of the nominee**,
  because the nominee has no account.
- Validates against Policy (`/internal/policies/:id`): status, incident date within the period, claim type allowed
  for the product/riders, and amount ≤ remaining sum insured.
- Review workflow with status history, officer assignment, info requests and a mock settlement (`SETTLE-<uuid>` reference).

**DB:** PostgreSQL `lifesure_claims` (Prisma).
**Blob:** `claim-documents`.
**Calls:** Policy (`/internal/policies/:id`).
**Publishes:** `claim.filed`, `claim.status_changed`, `claim.settled`.
**Consumes:** none.
**Env:** `DATABASE_URL`, `POLICY_SERVICE_URL`.

---

## 7. Notification Service (`services/notification-service/`)

**Responsibility:** tell people what happened.

- Pure event consumer plus a small read API for in-app notifications.
- Every handled event results in an **in-app** notification and an **email**. Selected events also send an **SMS** (mock: logged only).
- Templates are Handlebars files in `src/templates/<template-code>/{subject,email,sms,inapp}.hbs`.
- Email sending: Nodemailer over SMTP → Mailpit by default; any SMTP provider (SendGrid, Brevo, ...) by configuration.
- Recipient details (`userId`, `email`, `name`) come from the event's `recipient` field, so there are no sync calls.

**DB:** MongoDB `lifesure_notifications` (Mongoose).
**Publishes:** none.
**Consumes:** all customer-facing events (see EVENTS.md).
**Env:** `MONGO_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `FRONTEND_URL`.

---

## 8. Assistant Service (`services/assistant-service/`)

**Responsibility:** answer questions about LifeSure policy wordings with retrieval-augmented generation (RAG). See ADR-022.

- **Ingestion pipeline** (`src/rag/ingest.js`; run with `npm run ingest` or admin `POST /api/assistant/ingest`):
  1. *Load*: every `.pdf`, `.md` and `.txt` file in `KNOWLEDGE_DIR` (default `./knowledge`). Title, insurance type and product
     code come from `knowledge/manifest.json`.
  2. *Extract*: text per page (`unpdf`). Scanned PDFs (images only) have no text and fail; they would need OCR first.
  3. *Chunk*: split at headings ("## Renewal", "10. Renewal") so a chunk never spans sections, then into ~1,000-character
     chunks at sentence boundaries with a one-sentence overlap. Each chunk keeps its section and start page.
  4. *Embed*: "title + section + text" with the Foundry embedding deployment, in batches of 16.
  5. *Index*: upsert into Azure AI Search with ids `<docId>-<chunkIndex>`, delete the document's stale chunks, and delete
     documents whose file was removed. Re-running is idempotent.
- **Question answering** (`src/rag/assistant.service.js`): embed the question (plus the previous question, for follow-ups),
  run a hybrid search (keyword + vector, top `ASSISTANT_TOP_K`, optional `insuranceType` filter), build a prompt with numbered
  sources, call the Foundry chat deployment and return the answer with its `[n]` citations. If no chunk matches, a fixed
  "not found" answer is returned without calling the model.
- **Bundled documents:** three illustrative policy wordings (Family Health Shield, LifeProtect Term Plan, SecureDrive Motor).
  The sources are Markdown in `knowledge-src/`; `npm run docs:generate -w services/assistant-service` renders them to PDF in
  `knowledge/`. To add a document: put the file in `knowledge/`, add it to the manifest, then ingest.
- Stateless. Does not call other services and does not publish or consume events.

**DB:** none of its own. Azure AI Search index `AZURE_SEARCH_INDEX` (chunks + vectors).
**Calls:** Azure AI Foundry (Azure OpenAI v1 API: embeddings, chat completions) and Azure AI Search.
**Env:** `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_CHAT_DEPLOYMENT`, `AZURE_OPENAI_EMBEDDING_DEPLOYMENT`,
`AZURE_OPENAI_EMBEDDING_DIMENSIONS=1536`, `AZURE_SEARCH_ENDPOINT`, `AZURE_SEARCH_API_KEY`, `AZURE_SEARCH_INDEX=lifesure-policy-docs`,
`KNOWLEDGE_DIR=./knowledge`, `ASSISTANT_TOP_K=5`, `ASSISTANT_MAX_ANSWER_TOKENS=2000`, `ASSISTANT_RATE_LIMIT_PER_MIN=10`.
The `AZURE_*` values are optional at startup. While any is empty, the routes answer 503 and `/ready` lists what is missing.

---

## Shared packages (`packages/`)

| Package | Contents |
|---|---|
| `@lifesure/common` | `pino` logger, `AppError` classes, error-handler middleware, response helpers, `validate(zodSchema)` middleware, correlation-id middleware, internal HTTP client, `requireInternalKey` middleware, health router |
| `@lifesure/auth` | `requireAuth`, `requireRole(...roles)`, `isOwnerOrRole()` helpers that read gateway headers |
| `@lifesure/messaging` | `createPublisher()`, `subscribe(eventType, handler)`, RabbitMQ via amqplib, retries + DLQ, idempotency hook |
| `@lifesure/storage` | `uploadFile()`, `downloadStream()`, `deleteFile()` on top of `@azure/storage-blob` (works with Azurite and Azure) |
