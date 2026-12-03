# Events

## 1. Envelope

Every event uses the same envelope:

```json
{
  "eventId": "6f1b2c1e-1c3a-4c8e-9a43-1f8f0d6c2b11",
  "eventType": "policy.issued",
  "version": 1,
  "occurredAt": "2026-12-01T10:15:30.000Z",
  "source": "policy-service",
  "correlationId": "7f3c9a...",
  "recipient": { "userId": "uuid", "email": "a@b.com", "name": "Asha Rao", "phone": "9876543210" },
  "data": { }
}
```

- `eventType` uses `lower.dot.case`: `<entity>.<past-tense-verb>`.
- `recipient` is included when a human should be notified. It saves the Notification Service a lookup.
- Breaking changes to `data` require a new `version`. Consumers ignore unknown fields.

## 2. Transport (RabbitMQ)

| Item | Value |
|---|---|
| Publish target | Topic exchange `lifesure.events`, routing key = `eventType` |
| Per-consumer queue | `<service>.events` (e.g. `policy-service.events`), bound to the routing keys it handles |
| Retries | Up to 3 attempts (re-queued with an `x-attempt` header) |
| Dead letter | Exchange `lifesure.dlx` → queue `<service>.events.dlq` |

The `@lifesure/messaging` package hides the AMQP details:
```js
const broker = await createBroker({ url, serviceName, logger });
await broker.publish('policy.issued', data, { recipient, correlationId });
await broker.subscribe(['payment.succeeded', 'claim.settled'], handler, { idempotency }); // idempotency store supplied by the service
```

## 3. Rules
1. Publish **after** the DB transaction commits.
2. Handlers must be **idempotent**. The package checks `processed_events` before calling the handler and records the event after success.
3. A handler that throws is retried, and after 3 attempts the message goes to the DLQ. Log at `error` with the `eventId`.
4. Never put secrets or full card or bank numbers in events.

## 4. Catalog

| Event | Producer | Consumers | Trigger |
|---|---|---|---|
| `user.registered` | User | Notification | Successful registration |
| `user.kyc_status_changed` | User | Notification | KYC → VERIFIED / REJECTED |
| `application.submitted` | Policy | Product&Quote, Notification | Application submitted |
| `application.approved` | Policy | Notification | Auto-approval or admin approval → PAYMENT_PENDING |
| `application.referred` | Policy | Notification | Sent for manual underwriting |
| `application.rejected` | Policy | Notification | Declined automatically or by an admin |
| `payment.succeeded` | Payment | Policy, Notification | Mock payment succeeded |
| `payment.failed` | Payment | Notification | Mock payment failed |
| `payment.refunded` | Payment | Notification | Refund completed |
| `policy.issued` | Policy | Notification | New policy created |
| `policy.renewed` | Policy | Notification | Renewal payment applied |
| `policy.premium_due` | Policy (cron) | Notification | 7 days before a term-life instalment |
| `policy.renewal_due` | Policy (cron) | Notification | 30 and 7 days before end date |
| `policy.lapsed` | Policy (cron) | Notification | Grace period over |
| `policy.expired` | Policy (cron) | Notification | Annual policy ended without renewal |
| `policy.cancelled` | Policy | Payment, Notification | Customer cancellation |
| `claim.filed` | Claims | Notification | Claim created |
| `claim.status_changed` | Claims | Notification | Any status change except to SETTLED |
| `claim.settled` | Claims | Policy, Notification | Mock payout done |

## 5. Payloads (`data`)

```js
// user.registered
{ userId, email, firstName }

// user.kyc_status_changed
{ userId, kycStatus, reason }

// application.submitted
{ applicationId, applicationNumber, quoteId, productCode, insuranceType }

// application.approved
{ applicationId, applicationNumber, productCode, insuranceType, finalPremium, loadingPercent, expiresAt }

// application.referred
{ applicationId, applicationNumber, reasons: ["TL_HIGH_SUM_ASSURED"] }

// application.rejected
{ applicationId, applicationNumber, reasons: [...], notes }

// payment.succeeded
{ paymentId, paymentNumber, purpose, applicationId, policyId, amount, method, completedAt }

// payment.failed
{ paymentId, paymentNumber, purpose, applicationId, policyId, amount, failureReason }

// payment.refunded
{ paymentId, paymentNumber, refundId, refundAmount, reason }

// policy.issued
{ policyId, policyNumber, applicationId, insuranceType, productCode, startDate, endDate, sumInsured, premiumAmount, paymentFrequency }

// policy.renewed
{ policyId, policyNumber, newEndDate, premiumAmount }

// policy.premium_due
{ policyId, policyNumber, dueDate, amount }

// policy.renewal_due
{ policyId, policyNumber, endDate, daysLeft, estimatedAmount }

// policy.lapsed | policy.expired
{ policyId, policyNumber, date }

// policy.cancelled
{ policyId, policyNumber, reason, paymentId, refundAmount, withinFreeLook }

// claim.filed
{ claimId, claimNumber, policyId, policyNumber, claimType, claimedAmount }

// claim.status_changed
{ claimId, claimNumber, fromStatus, toStatus, note, approvedAmount }

// claim.settled
{ claimId, claimNumber, policyId, claimType, approvedAmount, settlementReference, terminatesPolicy }
```

## 6. Consumer behaviour

| Consumer | Event | Action |
|---|---|---|
| Product&Quote | `application.submitted` | quote.status = `CONVERTED` |
| Policy | `payment.succeeded` (NEW_POLICY) | Create the policy + nominees, generate the PDF, application → `COMPLETED`, publish `policy.issued` |
| Policy | `payment.succeeded` (RENEWAL) | end_date += 1 year, recalculate NCB/age, reset `total_claimed_amount`, publish `policy.renewed` |
| Policy | `payment.succeeded` (PREMIUM) | Advance `next_due_date` by the frequency; GRACE → ACTIVE |
| Policy | `claim.settled` | `total_claimed_amount += approvedAmount`; if `terminatesPolicy` → status `CLAIMED` |
| Payment | `policy.cancelled` | If `refundAmount > 0` → refund `paymentId`, publish `payment.refunded` |
| Notification | (all customer-facing events above) | Render the template → in-app + email (+ SMS for payment/policy/claim-settled) |
