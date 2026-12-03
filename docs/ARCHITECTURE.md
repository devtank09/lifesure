# Architecture

## 1. Goals

| Goal | How |
|---|---|
| Learn microservices fundamentals | 6 domain services + an AI assistant service + API gateway, database per service, sync + async communication |
| Realistic insurance domain | 4 insurance types, quote → apply → underwrite → pay → policy → claim lifecycle |
| Local-first, cloud-ready | Every local component has a 1:1 Azure equivalent; only configuration changes |
| Manageable scope | No service mesh, no Kubernetes, no CQRS/event sourcing |

### Out of scope (for now)
Agents/brokers & commissions, analytics service, real payment gateway, real KYC providers, cashless health
claims, policy revival, multi-currency, multi-language, mobile app.

## 2. System context

```mermaid
flowchart LR
    Customer([Customer])
    Officer([Claims Officer])
    Admin([Admin])
    LS[LifeSure Platform]
    Mail[(Email / SMS<br/>Mailpit locally)]

    Customer -->|browse, quote, buy, claim| LS
    Officer -->|review claims| LS
    Admin -->|underwriting, KYC, products| LS
    LS -->|notifications| Mail
```

## 3. Container view

```mermaid
flowchart TB
    FE[React SPA<br/>Vite]
    GW[API Gateway<br/>:8080]

    subgraph Services
        US[User Service<br/>:4001]
        PQ[Product & Quote Service<br/>:4002]
        PS[Policy Service<br/>:4003]
        PY[Payment Service<br/>:4004]
        CS[Claims Service<br/>:4005]
        NS[Notification Service<br/>:4006]
        AS[Assistant Service<br/>:4007]
    end

    subgraph Data
        PG[(PostgreSQL<br/>users · policies · payments · claims)]
        MG[(MongoDB<br/>products · notifications)]
        BL[(Blob Storage<br/>documents)]
    end

    MQ{{Message Broker<br/>RabbitMQ}}

    FE -->|HTTPS /api/*| GW
    GW --> US & PQ & PS & PY & CS & NS & AS
    AS -->|embeddings, chat| AIF[[Azure AI Foundry]]
    AS -->|hybrid search| AIS[(Azure AI Search)]

    US --> PG
    PS --> PG
    PY --> PG
    CS --> PG
    PQ --> MG
    NS --> MG

    US & PS & PY & CS -. files .-> BL

    PS -->|/internal| PQ
    PS -->|/internal| US
    PY -->|/internal| PS
    CS -->|/internal| PS

    US & PS & PY & CS -- publish --> MQ
    MQ -- consume --> PQ & PS & PY & NS
```

## 4. Services summary

| Service | Owns | DB |
|---|---|---|
| **API Gateway** | Routing, JWT verification, CORS, rate limiting, correlation IDs | none |
| **User Service** | Users, auth tokens, profiles, family members, KYC | PostgreSQL `lifesure_users` |
| **Product & Quote Service** | Product catalog, riders, premium calculators, quotes | MongoDB `lifesure_products` |
| **Policy Service** | Applications, underwriting, policies, nominees, renewals, schedulers | PostgreSQL `lifesure_policies` |
| **Payment Service** | Payments, mock gateway, receipts, refunds | PostgreSQL `lifesure_payments` |
| **Claims Service** | Claims, claim documents, review workflow, settlement | PostgreSQL `lifesure_claims` |
| **Notification Service** | Email/SMS/in-app notifications triggered by events | MongoDB `lifesure_notifications` |
| **Assistant Service** | Policy Q&A chat: RAG over the policy wordings (ADR-022) | Azure AI Search index (models in Azure AI Foundry) |

Details: [SERVICES.md](SERVICES.md).

## 5. Communication

### 5.1 Synchronous (REST/JSON)
- **Browser → Gateway → Service** for all user actions.
- **Service → Service** only through `/internal/*` endpoints, and only when an answer is needed *now*:

| Caller | Callee | Why |
|---|---|---|
| Policy | Product & Quote | Fetch/lock a quote; recalculate renewal premium |
| Policy | User | Check KYC status, get proposer profile |
| Payment | Policy | Get the authoritative payable amount (`/internal/payables`) |
| Claims | Policy | Validate policy status, coverage & remaining sum insured |

Internal calls use a shared HTTP client with a 5s timeout, 2 retries on network errors and the `x-internal-key` header.
They also forward `x-correlation-id`.

### 5.2 Asynchronous (events)
Everything that is a *side effect* or *reaction* goes through events (choreography, no central orchestrator).
Envelope, routing and the full catalog are in [EVENTS.md](EVENTS.md).

## 6. Key flows

### 6.1 Buy a policy (choreographed saga)

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant GW as Gateway
    participant PQ as Product&Quote
    participant PS as Policy
    participant US as User
    participant PY as Payment
    participant MQ as Broker
    participant NS as Notification

    C->>GW: POST /api/quotes (input, riders)
    GW->>PQ: calculate + save quote
    PQ-->>C: quote (premium breakdown, validUntil)

    C->>GW: POST /api/applications {quoteId}
    GW->>PS: create DRAFT
    PS->>PQ: GET /internal/quotes/:id (lock premium)
    C->>GW: PATCH /api/applications/:id (details, nominees, declarations)
    C->>GW: POST /api/applications/:id/submit
    PS->>US: GET /internal/users/:id (KYC must be VERIFIED)
    PS->>PS: run underwriting rules
    PS-)MQ: application.submitted + application.approved|referred|rejected
    MQ-)PQ: mark quote CONVERTED
    MQ-)NS: email customer

    C->>GW: POST /api/payments {purpose: NEW_POLICY, applicationId}
    GW->>PY: create payment
    PY->>PS: GET /internal/payables (authoritative amount)
    PY-->>C: paymentId + mock checkout URL
    C->>GW: POST /api/payments/:id/confirm (mock card/UPI)
    PY-)MQ: payment.succeeded
    MQ-)PS: issue policy, generate PDF → Blob
    PS-)MQ: policy.issued
    MQ-)NS: email "Your policy is issued" 
```

If the payment fails, the service publishes `payment.failed`. The application stays `PAYMENT_PENDING` and the customer can retry
until the application expires.

### 6.2 File and settle a claim

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    actor O as Claims Officer
    participant CS as Claims
    participant PS as Policy
    participant MQ as Broker
    participant NS as Notification

    C->>CS: POST /api/claims
    CS->>PS: GET /internal/policies/:id (active? covered? remaining SI?)
    CS-)MQ: claim.filed
    MQ-)NS: acknowledgement email
    C->>CS: POST /api/claims/:id/documents
    O->>CS: POST /api/claims/:id/status UNDER_REVIEW → APPROVED (approvedAmount)
    CS-)MQ: claim.status_changed
    O->>CS: POST /api/claims/:id/status SETTLED (mock payout)
    CS-)MQ: claim.settled
    MQ-)PS: update claimed total / terminate policy if death/theft
    MQ-)NS: settlement email
```

### 6.3 Scheduled jobs (Policy Service, `node-cron`, daily 01:00)
- Send `policy.renewal_due` 30 days and 7 days before `end_date` (annual products).
- Send `policy.premium_due` 7 days before `next_due_date` (term life instalments).
- Move overdue term-life policies `ACTIVE → GRACE → LAPSED`.
- Move ended annual policies to `EXPIRED`.
- Move stale `PAYMENT_PENDING` applications to `EXPIRED`.

Run only **one instance** of the Policy Service (the default in Docker Compose). This avoids duplicate job runs.

## 7. Cross-cutting concerns

### 7.1 Authentication & authorization
- The User Service issues a **JWT access token** (15 min) with the claims `sub`, `email`, `name` and `role`. It also issues a **refresh token**
  (7 days). The refresh token is random, its hash is stored in the DB, and it is sent as an `httpOnly` cookie scoped to `/api/auth`.
- The Gateway verifies the access token. It **strips any incoming `x-user-*` headers**, then sets
  `x-user-id`, `x-user-email`, `x-user-name` and `x-user-role`.
- Services use the shared `@lifesure/auth` middleware (`requireAuth`, `requireRole(...)`) and check ownership
  (customers can see only their own resources).
- Roles: `CUSTOMER`, `CLAIMS_OFFICER` and `ADMIN`.

### 7.2 Security basics
- Passwords hashed with bcrypt (`bcryptjs`, cost 12).
- `helmet`, CORS restricted to the frontend origin, and `express-rate-limit` on `/api/auth/*`.
- Every request body is validated with Zod; unknown fields are stripped.
- Uploads: max 5 MB, only `application/pdf`, `image/jpeg` and `image/png`; stored with generated names.
- Sensitive values (bank account numbers) are masked in API responses (`XXXXXX1234`).
- Secrets live in the root `.env` (on the laptop and on the Azure VM, `chmod 600`). They are never committed.

### 7.3 Observability
- Structured JSON logs (`pino`) with `service`, `correlationId`, `userId`.
- The Gateway creates `x-correlation-id` if it is missing. It is propagated to internal calls and to event envelopes.
- `GET /health` (liveness) and `GET /ready` (DB + broker connectivity) on every service.
- Logs go to stdout and are read with `docker compose logs`.

### 7.4 Reliability
- Consumers are idempotent (a `processed_events` table/collection keyed by `eventId`).
- Failed messages are retried 3 times, then sent to a dead-letter queue.
- Events are published **after** the DB transaction commits. Known limitation: a crash in between loses the event.
  A transactional outbox is a stretch goal (see ADR-013).

### 7.5 File storage
Blob containers: `kyc-documents`, `policy-documents`, `receipts`, `claim-documents`.
Path pattern: `{userId}/{entityId}/{uuid}-{sanitizedFileName}`.
Downloads are **streamed through the owning service** after an ownership check. No public blob access.

## 8. Environments

The same `docker-compose.yml` runs on a laptop and on the Azure VM (ADR-015).

| Concern | Local | Azure VM |
|---|---|---|
| Frontend hosting | Vite dev server :5173 (dev mode) or `web` container | `web` container: Caddy serves the React build and proxies `/api` (80/443, auto HTTPS) |
| Services | Node processes (dev mode) or containers | Containers |
| PostgreSQL / MongoDB | Containers | Containers (Docker volumes on the VM disk) |
| Broker | RabbitMQ container | RabbitMQ container |
| Blob | Azurite container | Azurite container (optional: Azure Storage Account) |
| Email | Mailpit container | Mailpit (optional: real SMTP provider) |
| Secrets | root `.env` | root `.env` on the VM |
| Logs | stdout | `docker compose logs` |

Details: [LOCAL_SETUP.md](LOCAL_SETUP.md) and [DEPLOYMENT_AZURE.md](DEPLOYMENT_AZURE.md).
