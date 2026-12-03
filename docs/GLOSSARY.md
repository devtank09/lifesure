# Glossary

## Insurance terms
| Term | Meaning |
|---|---|
| **Proposer** | The person buying the policy (the LifeSure customer) |
| **Insured / Life assured** | The person (or vehicle) covered by the policy. Can differ from the proposer (e.g. a child in a health floater) |
| **Nominee** | Person who receives the payout if the insured dies |
| **Appointee** | Adult who receives the payout on behalf of a minor nominee |
| **Sum Insured (SI) / Sum Assured (SA)** | Maximum amount payable. "Sum assured" is used for life insurance |
| **Premium** | Price paid for cover, annually or in instalments |
| **Rider / Add-on** | Optional extra cover bought with a base policy, at extra premium |
| **Loading** | Increase in premium for higher risk (smoker, pre-existing disease, underwriter decision) |
| **Underwriting** | Assessing the risk of an application and deciding to accept, load or decline |
| **Pre-existing disease (PED)** | Medical condition the insured had before buying a health policy |
| **Family floater** | One health policy whose sum insured is shared by all covered family members |
| **Free-look period** | Days after issuance during which a customer can cancel for a full refund |
| **Grace period** | Extra days after a premium due date during which cover continues |
| **Lapse** | Policy stops because a premium wasn't paid within the grace period |
| **Renewal** | Extending an annual policy for another year |
| **Claim** | Request for payment under the policy after an insured event |
| **Settlement** | Payment of an approved claim |
| **Occupation class** | Risk grouping of jobs used in personal accident pricing |
| **IDV (Insured Declared Value)** | Current market value of a vehicle, i.e. the maximum payout for total loss/theft |
| **Own Damage (OD)** | Motor cover for damage to the insured's own vehicle |
| **Third Party (TP)** | Motor cover for liability towards others (legally mandatory in many countries) |
| **Comprehensive** | Motor policy with both OD and TP |
| **NCB (No Claim Bonus)** | Discount on OD premium for consecutive claim-free years |
| **Zero depreciation** | Motor add-on that pays the full cost of replaced parts without deducting depreciation |
| **KYC (Know Your Customer)** | Identity and address verification of the customer |
| **TTD** | Temporary Total Disablement: weekly benefit while unable to work after an accident |

## Technical terms
| Term | Meaning |
|---|---|
| **API Gateway** | Single entry point that routes, authenticates and protects requests to services |
| **Database per service** | Each service owns its data. Others access it only through its API/events |
| **Saga (choreography)** | Multi-service business transaction coordinated through events, without a central controller |
| **Idempotency** | Processing the same request/event twice has the same effect as processing it once |
| **Idempotency-Key** | Client-generated key that lets the server detect duplicate payment requests |
| **Dead-letter queue (DLQ)** | Where messages go after repeated processing failures |
| **Correlation ID** | ID attached to a request and all its downstream calls/events, for tracing |
| **Transactional outbox** | Pattern that writes events to a DB table in the same transaction, then publishes them reliably |
| **Managed identity** | Azure identity for an app, used to access other Azure resources without secrets |
| **Internal ingress** | Container App reachable only from inside its environment, not from the internet |
| **Azurite** | Local emulator for Azure Storage |
| **Mailpit** | Local SMTP server with a web UI that catches outgoing email |
