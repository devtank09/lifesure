# API Specification

All public endpoints are reached through the gateway at `http://localhost:8080/api/...`.
`/internal/...` endpoints are called service-to-service only (direct service URL + `x-internal-key`).

When an endpoint is implemented, add its full request/response schema to the service's Swagger file
(`src/openapi.yaml`, served at `/docs`) during Phase 7.

## Conventions

### Auth column legend
`Public` = no token · `Customer` / `Officer` / `Admin` = role required · `Owner` = the customer who owns the resource,
or staff (`Officer`/`Admin`) where it makes sense.

### Success response
```json
{ "data": { ... } }
```
List response:
```json
{ "data": [ ... ], "meta": { "page": 1, "limit": 20, "total": 57 } }
```
Query params for lists: `page` (default 1), `limit` (default 20, max 100), `sort` (e.g. `-createdAt`), plus the filters listed below.

### Error response
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "input.age", "message": "Must be between 18 and 65" }],
    "correlationId": "7f3c..."
  }
}
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Zod validation failed |
| 401 | `UNAUTHENTICATED` | missing/invalid/expired token |
| 403 | `FORBIDDEN` | wrong role or not owner |
| 404 | `NOT_FOUND` | resource missing (also used for other users' resources) |
| 409 | `CONFLICT` | duplicate (e.g. email exists) |
| 422 | `BUSINESS_RULE_VIOLATION` | e.g. KYC not verified, policy not active, invalid status transition |
| 429 | `RATE_LIMITED` | |
| 502/503 | `UPSTREAM_ERROR` / `SERVICE_UNAVAILABLE` | dependency down |
| 500 | `INTERNAL_ERROR` | |

### Common headers
| Header | Direction | Notes |
|---|---|---|
| `Authorization: Bearer <jwt>` | client → gateway | |
| `x-correlation-id` | both | created by the gateway if absent |
| `x-user-id`, `x-user-email`, `x-user-name`, `x-user-role` | gateway → service | set by the gateway only |
| `x-internal-key` | service → service | `/internal/*` only |
| `Idempotency-Key` | client → payment | required on `POST /api/payments` |

### Health (every service)
`GET /health` → `200 {status:"ok"}` · `GET /ready` → `200` when the DB and broker are reachable, else `503`.

---

## 1. User Service

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | Public | `{email, phone, password, firstName, lastName}` → user + tokens. Password: min 8 chars, 1 letter, 1 digit |
| POST | `/api/auth/login` | Public | `{email, password}` → `{accessToken, user}` + refresh cookie |
| POST | `/api/auth/refresh` | Public (cookie) | Rotates the refresh token → new `accessToken` |
| POST | `/api/auth/logout` | Public (cookie) | Revokes the refresh token, clears the cookie |
| GET | `/api/users/me` | Any | User + profile + KYC status |
| PATCH | `/api/users/me` | Any | Update profile (DOB, gender, address, occupation, income, phone) |
| GET | `/api/users/me/family-members` | Customer | List |
| POST | `/api/users/me/family-members` | Customer | Add `{fullName, relationship, dateOfBirth, gender}` |
| PATCH | `/api/users/me/family-members/:id` | Customer | Update |
| DELETE | `/api/users/me/family-members/:id` | Customer | Remove |
| GET | `/api/users/me/kyc` | Customer | Status + uploaded docs |
| POST | `/api/users/me/kyc/documents` | Customer | multipart: `docType`, `file` → auto-verifies when ID + address proof both exist |
| GET | `/api/users/me/kyc/documents/:docId/file` | Owner | Stream the file |
| GET | `/api/users` | Admin | Filters: `role`, `status`, `kycStatus`, `q` (email/name) |
| GET | `/api/users/:id` | Admin | Detail incl. KYC docs |
| POST | `/api/users` | Admin | Create a staff user `{email, password, role, firstName, lastName}` |
| PATCH | `/api/users/:id/status` | Admin | `{status: ACTIVE\|SUSPENDED}` |
| PATCH | `/api/users/:id/kyc` | Admin | `{kycStatus: VERIFIED\|REJECTED, reason?}` (reason required for REJECTED) |
| GET | `/api/users/:id/kyc/documents/:docId/file` | Admin | Stream a customer's KYC file (for review) |
| GET | `/internal/users/:id` | Internal | `{id, email, phone, name, role, status, kycStatus, profile, familyMembers}` |

## 2. Product & Quote Service

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/products` | Public | Filters: `type`. Active products only (admins: `?includeInactive=true`). Admins also receive `rates` |
| GET | `/api/products/:code` | Public | Full product incl. riders, options, eligibility |
| POST | `/api/quotes/calculate` | Public | `{productCode, input, riders[], paymentFrequency}` → premium breakdown (not saved) |
| POST | `/api/quotes` | Customer | Same body → saved quote (valid 30 days). Staff get 403 |
| GET | `/api/quotes/me` | Customer | My quotes. Filter: `status` |
| GET | `/api/quotes/:id` | Owner, Officer, Admin | Quote detail (other customers get 404) |
| POST | `/api/products` | Admin | Create product |
| PUT | `/api/products/:code` | Admin | Update (increments `version`; existing quotes keep their snapshot) |
| PATCH | `/api/products/:code/status` | Admin | `{isActive}` |
| GET | `/internal/quotes/:id` | Internal | Quote + `isValid` (ACTIVE and not expired) |
| POST | `/internal/premium/calculate` | Internal | `{productCode, input, riders, paymentFrequency}` → breakdown (used for renewals) |

## 3. Policy Service

### Applications
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/applications` | Customer | `{quoteId}` → DRAFT with the locked premium. 422 if the quote is invalid or not owned |
| GET | `/api/applications/me` | Customer | Filter: `status` |
| GET | `/api/applications/:id` | Owner | Detail |
| PATCH | `/api/applications/:id` | Owner | DRAFT only: `{proposerDetails, insuredDetails, nominees[], declarations}` |
| POST | `/api/applications/:id/submit` | Owner | Validates completeness + KYC, runs underwriting → returns the new status + reasons |
| POST | `/api/applications/:id/cancel` | Owner | From DRAFT / PAYMENT_PENDING |
| GET | `/api/applications` | Admin | Filters: `status`, `insuranceType` (the underwriting queue = `status=UNDER_REVIEW`) |
| POST | `/api/applications/:id/decision` | Admin | `{decision: APPROVE\|REJECT, loadingPercent? (0–100), notes}` |

### Policies
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/policies/me` | Customer | Filters: `status`, `insuranceType` |
| GET | `/api/policies/:id` | Owner | Detail incl. nominees, riders, history, next due / renewal info |
| GET | `/api/policies/:id/document` | Owner | Stream the policy PDF |
| GET | `/api/policies/:id/renewal-quote` | Owner | `{eligible, reason?, amount, breakdown, newEndDate}` |
| POST | `/api/policies/:id/cancel` | Owner | `{reason}` → refund per BUSINESS_RULES.md §9 |
| PUT | `/api/policies/:id/nominees` | Owner | Replace nominees (shares = 100) → `ENDORSED` history event |
| GET | `/api/policies` | Officer, Admin | Filters: `status`, `insuranceType`, `q` (policy number) |
| GET | `/internal/policies/:id` | Internal | Policy + `remainingSumInsured`, riders, product claim types, user contact |
| GET | `/internal/payables` | Internal | Query: `purpose` + `applicationId` or `policyId`, `userId` → `{payable: true, amount, description, userId}` or `{payable:false, reason}` |
| POST | `/internal/jobs/:jobName/run` | Internal | Non-production only: run a cron job now (`renewal-reminders`, `premium-due`, `lapse-check`, `expire-policies`, `expire-applications`) |

## 4. Payment Service

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/payments` | Customer | Header `Idempotency-Key`. `{purpose, applicationId? , policyId?}` → `{payment, checkoutPath: "/app/checkout/<id>"}` |
| GET | `/api/payments/:id` | Owner | Status poll |
| POST | `/api/payments/:id/confirm` | Owner | `{method: CARD, card:{number, expiry, cvv, name}}` \| `{method: UPI, upiId}` \| `{method: NETBANKING, bankCode}` → final status |
| GET | `/api/payments/me` | Customer | My payment history |
| GET | `/api/payments/:id/receipt` | Owner | Stream the receipt PDF (SUCCEEDED only) |
| GET | `/api/payments` | Admin | Filters: `status`, `purpose`, `userId`, date range |
| POST | `/api/payments/:id/refund` | Admin | `{amount, reason}` (≤ remaining refundable amount) |

CVV and full card numbers are **never stored or logged**.

## 5. Claims Service

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/claims` | Customer, Officer, Admin | `{policyId, claimType, incidentDate, description, claimedAmount, typeDetails, payeeDetails}`. Staff filing on behalf must set `onBehalfOfNominee: true` |
| GET | `/api/claims/me` | Customer | My claims |
| GET | `/api/claims/:id` | Owner | Detail + documents + history |
| POST | `/api/claims/:id/documents` | Owner | multipart `docType`, `file` (not allowed in final states) |
| GET | `/api/claims/:id/documents/:docId/file` | Owner | Stream |
| POST | `/api/claims/:id/respond` | Owner | `{note}`, INFO_REQUESTED → UNDER_REVIEW |
| POST | `/api/claims/:id/withdraw` | Owner | From SUBMITTED / INFO_REQUESTED |
| GET | `/api/claims` | Officer, Admin | Filters: `status`, `assignedTo` (`me`), `insuranceType` |
| POST | `/api/claims/:id/assign` | Officer, Admin | `{officerId}` (officers may only assign themselves) |
| POST | `/api/claims/:id/status` | Officer, Admin | `{toStatus, note, approvedAmount?, rejectionReason?}`. Must follow the lifecycle in DATA_MODEL.md |

## 6. Notification Service

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/notifications/me` | Any | In-app notifications. Filter `unread=true` |
| GET | `/api/notifications/me/unread-count` | Any | `{count}` (for the header bell) |
| PATCH | `/api/notifications/:id/read` | Owner | Mark read |
| PATCH | `/api/notifications/me/read-all` | Any | Mark all read |
| GET | `/api/notifications` | Admin | Delivery log. Filters: `channel`, `status`, `eventType`, `userId` |

## 7. Assistant Service (Policy Q&A, RAG)

All routes answer `503 SERVICE_UNAVAILABLE` while the Azure settings are missing, and `502 UPSTREAM_ERROR` when Azure fails.

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/assistant/ask` | Any | `{question (3-1000 chars), insuranceType?, history?: [{role: "user"/"assistant", content}] (max 6)}` → `{answer, citations: [{number, title, insuranceType, section, page, excerpt}]}`. Only cited sources are returned. Rate limit: `ASSISTANT_RATE_LIMIT_PER_MIN` per user (429 `RATE_LIMITED`) |
| GET | `/api/assistant/documents` | Any | Indexed documents: `[{docId, title, insuranceType, chunks}]` |
| POST | `/api/assistant/ingest` | Admin | Runs the ingestion pipeline over `KNOWLEDGE_DIR` → `{documents: [{docId, title, pages, chunks, uploaded, deleted}], failed: [{file, error}], removed: [docId]}` |
