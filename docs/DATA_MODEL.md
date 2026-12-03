# Data Model

## Conventions
- **PostgreSQL:** tables are `snake_case` plural; Prisma models are `PascalCase` and mapped with `@@map`. Primary keys are `uuid`
  (`gen_random_uuid()`). Every table has `created_at` and `updated_at` (`timestamptz`).
- **MongoDB:** collections are `camelCase` plural with `createdAt`/`updatedAt` (Mongoose timestamps).
- **Money:** INR. Stored as `NUMERIC(12,2)` in PostgreSQL and as a `Number` rounded to 2 decimals in MongoDB.
  All arithmetic is rounded at the end of each step (`Math.round(x * 100) / 100`).
- **Dates:** `date` for business dates (start/end/incident), `timestamptz` for events. All times are UTC.
- **Cross-service references** (for example `user_id` in Policy) are plain UUID columns, **not** foreign keys.
- **Human-readable numbers** come from a Postgres sequence (or a Mongo `counters` collection), zero-padded to 6 digits:

| Entity | Format | Example |
|---|---|---|
| Quote | `Q-{YYYY}-{seq}` | `Q-2026-000123` |
| Application | `APP-{YYYY}-{seq}` | `APP-2026-000045` |
| Policy | `LS-{TYPE}-{YYYY}-{seq}` (`HLT`, `PAC`, `TRM`, `MOT`) | `LS-MOT-2026-000007` |
| Payment | `PAY-{YYYY}-{seq}` | `PAY-2026-000310` |
| Claim | `CLM-{YYYY}-{seq}` | `CLM-2026-000002` |

## Shared enums

```
InsuranceType   = HEALTH | PERSONAL_ACCIDENT | TERM_LIFE | MOTOR
Role            = CUSTOMER | CLAIMS_OFFICER | ADMIN
PaymentFrequency= ANNUAL | HALF_YEARLY | QUARTERLY | MONTHLY   (non-annual only for TERM_LIFE)
Gender          = MALE | FEMALE | OTHER
Relationship    = SELF | SPOUSE | SON | DAUGHTER | FATHER | MOTHER | OTHER
```

---

## 1. User Service: PostgreSQL `lifesure_users`

### `users`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| email | varchar(255) unique | lower-cased |
| phone | varchar(15) | |
| password_hash | varchar | bcrypt |
| role | Role | default `CUSTOMER` |
| status | `ACTIVE \| SUSPENDED` | |
| last_login_at | timestamptz | |

### `refresh_tokens`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users | |
| token_hash | varchar | SHA-256 of the token |
| expires_at | timestamptz | |
| revoked_at | timestamptz null | set on logout and rotation |

### `customer_profiles`
| Column | Type | Notes |
|---|---|---|
| user_id | uuid PK FK → users | |
| first_name, last_name | varchar | |
| date_of_birth | date | |
| gender | Gender | |
| address_line1, address_line2, city, state, pincode | varchar | |
| city_tier | smallint 1–3 | derived from city list; used for pricing |
| occupation | varchar | |
| occupation_class | smallint 1–4 | used by Personal Accident |
| annual_income | numeric(12,2) | |
| kyc_status | `NOT_STARTED \| VERIFIED \| REJECTED` | |
| kyc_rejection_reason | text null | |

### `family_members`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users | |
| full_name | varchar | |
| relationship | Relationship | not `SELF` |
| date_of_birth | date | |
| gender | Gender | |

### `kyc_documents`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users | |
| doc_type | `ID_PROOF \| ADDRESS_PROOF \| PHOTO` | |
| file_name, mime_type, size_bytes | | |
| blob_path | varchar | |

---

## 2. Product & Quote Service: MongoDB `lifesure_products`

### `products`
```js
{
  _id, code: "MOTOR_SECURE_DRIVE",          // unique, immutable
  type: "MOTOR",                             // InsuranceType
  name, tagline, description,
  features: [String], exclusions: [String],
  eligibility: { minAge, maxAge, ... },      // type-specific
  options: {                                 // what the customer can pick
    sumInsured: [Number],                    // or idv range for motor
    policyTermYears: [Number],               // term life only
    paymentFrequencies: ["ANNUAL", ...]
  },
  rates: { ... },                            // type-specific rate tables (BUSINESS_RULES.md)
  taxRate: 0.18,                             // per product (BUSINESS_RULES.md §1)
  riders: [{
    code: "ZERO_DEP", name, description,
    pricing: { method: "PERCENT_OF_BASE" | "PERCENT_OF_OD" | "FLAT" | "PER_MEMBER" | "PER_1000_SI", value },
    constraints: { maxVehicleAgeYears: 5, ... }
  }],
  claimTypes: ["OWN_DAMAGE", "THEFT", "THIRD_PARTY"],
  isActive: true, version: 1, createdAt, updatedAt
}
```
Seed data: one product per type (`HEALTH_FAMILY_SHIELD`, `PA_SAFE_GUARD`, `TERM_LIFE_PROTECT`, `MOTOR_SECURE_DRIVE`).

### `quotes`
```js
{
  _id, quoteNumber: "Q-2026-000123",
  userId,                                   // UUID from User Service
  productCode, productName, productVersion, type,
  input: { ... },                           // type-specific (see BUSINESS_RULES.md §2–5)
  selectedRiders: ["ZERO_DEP"],
  paymentFrequency: "ANNUAL",
  sumInsured,                               // IDV for motor (0 for third-party only)
  policyTermYears,                          // 1 for annual products
  premium: {
    basePremium, loadings, discounts,       // base already includes loadings/discounts
    riders: [{ code, name, premium }], riderPremium,
    netPremium, taxRate, tax, totalAnnualPremium,
    paymentFrequency, instalmentsPerYear,
    instalmentAmount,                       // = total for ANNUAL
    breakdown: [{ label, amount, kind }],   // kind: line | rider | subtotal | total
    details: { ... }                        // type-specific, e.g. motor { idv, ncbPercent, vehicleAgeYears }
  },
  status: "ACTIVE" | "EXPIRED" | "CONVERTED",
  validUntil,                               // createdAt + 30 days
  createdAt, updatedAt
}
```

### `counters`
`{ _id: "quote-2026", seq: 123 }`

### `processed_events`
`{ _id: eventId, eventType, processedAt }`

---

## 3. Policy Service: PostgreSQL `lifesure_policies`

### `policy_applications`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| application_number | varchar unique | |
| user_id | uuid | |
| quote_id | varchar | Mongo ObjectId as string |
| product_code | varchar | |
| insurance_type | InsuranceType | |
| status | ApplicationStatus | see lifecycle |
| sum_insured | numeric(14,2) | IDV for motor |
| policy_term_years | smallint | 1 for annual products |
| payment_frequency | PaymentFrequency | |
| quoted_premium | numeric(12,2) | instalment amount locked from the quote |
| loading_percent | numeric(5,2) default 0 | set by admin on referral |
| final_premium | numeric(12,2) | quoted × (1 + loading) |
| quote_snapshot | jsonb | the quote input, riders and breakdown at creation time |
| proposer_details | jsonb | name, DOB, contact, address |
| insured_details | jsonb | type-specific: members[], vehicle{}, life assured{} |
| declarations | jsonb | answers to the health/lifestyle/vehicle questions |
| underwriting_decision | `AUTO_APPROVED \| REFERRED \| DECLINED` null | |
| underwriting_reasons | jsonb | list of rule codes that fired |
| decision_notes | text | |
| decided_by | uuid null | admin user id |
| submitted_at, decided_at, expires_at | timestamptz | |

### `policies`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| policy_number | varchar unique | |
| application_id | uuid FK → policy_applications | |
| user_id | uuid | |
| product_code | varchar | |
| insurance_type | InsuranceType | |
| status | PolicyStatus | see lifecycle |
| sum_insured | numeric(14,2) | |
| premium_amount | numeric(12,2) | per instalment |
| payment_frequency | PaymentFrequency | |
| start_date, end_date | date | |
| next_due_date | date null | term life instalments only |
| coverage_details | jsonb | insured members / vehicle / life assured |
| riders | jsonb | `[{code, name, premium}]` |
| quote_input | jsonb | used to recalculate renewal premium |
| total_claimed_amount | numeric(14,2) default 0 | sum of settled claims this period |
| current_period_payment_id | uuid | payment that funded the current period (used for refunds) |
| document_blob_path | varchar | policy PDF |
| issued_at, cancelled_at | timestamptz | |
| cancellation_reason | text | |

### `nominees`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| application_id | uuid FK null | while in draft |
| policy_id | uuid FK null | after issuance |
| full_name, relationship, date_of_birth | | |
| share_percent | numeric(5,2) | shares for a policy must total 100 |
| appointee_name | varchar null | required if the nominee is a minor |

Nominees are required for `TERM_LIFE` and `PERSONAL_ACCIDENT` and optional otherwise.

### `policy_events` (audit/history)
`id, policy_id, event_type (ISSUED|RENEWED|PREMIUM_PAID|ENDORSED|GRACE|LAPSED|EXPIRED|CANCELLED|CLAIM_SETTLED), details jsonb, created_at`

### `processed_events`
`event_id (PK), event_type, processed_at`

### Application lifecycle
```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PAYMENT_PENDING: submit / AUTO_APPROVED
    DRAFT --> UNDER_REVIEW: submit / REFERRED
    DRAFT --> REJECTED: submit / DECLINED
    UNDER_REVIEW --> PAYMENT_PENDING: admin approves (optional loading)
    UNDER_REVIEW --> REJECTED: admin rejects
    PAYMENT_PENDING --> COMPLETED: payment.succeeded → policy issued
    PAYMENT_PENDING --> EXPIRED: expires_at passed
    DRAFT --> CANCELLED: customer cancels
    PAYMENT_PENDING --> CANCELLED: customer cancels
    COMPLETED --> [*]
```
`expires_at` = the quote's `validUntil` (and at least 7 days after approval).

### Policy lifecycle
```mermaid
stateDiagram-v2
    [*] --> ACTIVE: issued
    ACTIVE --> GRACE: term-life instalment overdue
    GRACE --> ACTIVE: premium paid
    GRACE --> LAPSED: grace period over
    ACTIVE --> ACTIVE: renewed (end_date + 1 yr)
    ACTIVE --> EXPIRED: end_date passed, not renewed
    ACTIVE --> CANCELLED: customer cancels
    ACTIVE --> CLAIMED: death / theft claim settled
    LAPSED --> [*]
    EXPIRED --> [*]
    CANCELLED --> [*]
    CLAIMED --> [*]
```

---

## 4. Payment Service: PostgreSQL `lifesure_payments`

### `payments`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| payment_number | varchar unique | |
| user_id | uuid | |
| purpose | `NEW_POLICY \| RENEWAL \| PREMIUM` | |
| application_id | uuid null | for NEW_POLICY |
| policy_id | uuid null | for RENEWAL / PREMIUM |
| amount | numeric(12,2) | from `/internal/payables` |
| currency | char(3) | `INR` |
| status | `CREATED \| PROCESSING \| SUCCEEDED \| FAILED \| REFUNDED \| PARTIALLY_REFUNDED` | |
| method | `CARD \| UPI \| NETBANKING` null | |
| method_details | jsonb | `{ cardLast4 }`, `{ upiId }`, `{ bankCode }` |
| gateway_txn_id | varchar null | `MOCK-<uuid>` |
| failure_reason | varchar null | |
| idempotency_key | varchar unique | |
| receipt_blob_path | varchar null | |
| completed_at | timestamptz null | |

A failed payment is final. A retry creates a new payment with a new idempotency key.

### `refunds`
`id, payment_id FK, amount, reason, status (SUCCEEDED|FAILED), initiated_by (SYSTEM|admin uuid), source_event_id, created_at`

### `processed_events`
Same as the other Postgres services.

---

## 5. Claims Service: PostgreSQL `lifesure_claims`

### `claims`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| claim_number | varchar unique | |
| policy_id | uuid | |
| policy_number | varchar | denormalized for display |
| user_id | uuid | policy owner |
| filed_by | uuid | customer or officer (on behalf) |
| insurance_type | InsuranceType | |
| claim_type | ClaimType | allowed values per type in BUSINESS_RULES.md §8 |
| incident_date | date | |
| description | text | |
| claimed_amount | numeric(14,2) | |
| approved_amount | numeric(14,2) null | |
| status | ClaimStatus | |
| assigned_to | uuid null | claims officer |
| type_details | jsonb | hospital name, FIR number, garage, etc. |
| payee_details | jsonb | `{ name, accountNumber (masked on read), ifsc }` |
| settlement_reference | varchar null | `SETTLE-<uuid>` |
| rejection_reason | text null | |
| settled_at | timestamptz null | |

### `claim_documents`
`id, claim_id FK, doc_type, file_name, mime_type, size_bytes, blob_path, uploaded_by, created_at`

### `claim_status_history`
`id, claim_id FK, from_status, to_status, note, changed_by, created_at`

### Claim lifecycle
```mermaid
stateDiagram-v2
    [*] --> SUBMITTED
    SUBMITTED --> UNDER_REVIEW: officer picks up / assigned
    UNDER_REVIEW --> INFO_REQUESTED: officer needs more
    INFO_REQUESTED --> UNDER_REVIEW: customer responds
    UNDER_REVIEW --> APPROVED: approvedAmount set
    UNDER_REVIEW --> REJECTED: reason required
    APPROVED --> SETTLED: mock payout
    SUBMITTED --> WITHDRAWN: customer
    INFO_REQUESTED --> WITHDRAWN: customer
    SETTLED --> [*]
    REJECTED --> [*]
    WITHDRAWN --> [*]
```

---

## 6. Notification Service: MongoDB `lifesure_notifications`

### `notifications`
```js
{
  _id, userId, eventId, eventType,
  templateCode: "policy-issued",
  channel: "EMAIL" | "SMS" | "IN_APP",
  to,                         // email / phone / userId
  subject, body,              // rendered
  link,                       // frontend deep link, e.g. /app/policies/<id>
  status: "SENT" | "FAILED" | "SKIPPED",
  error,
  read: false,                // IN_APP only
  createdAt, sentAt
}
```
Unique index: `{ eventId: 1, channel: 1 }` (idempotency).
