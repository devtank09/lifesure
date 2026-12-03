# Business Rules

> ⚠️ **Illustrative only.** These formulas and rules are simplified for learning. They are not actuarially
> sound and do not reflect any real insurer or regulation. Rates live in each product's `rates` field
> (MongoDB), so they can be changed without code changes. The values below are the **seed values**.

## 1. Common premium rules

1. **Order of calculation:** base premium → loadings → discounts → riders/add-ons = **net premium** →
   tax → **total annual premium** → instalment amount.
2. **Rounding:** round to 2 decimals after every step (`Math.round(x * 100) / 100`).
3. **Tax:** `taxRate` is set per product. Seed values: `HEALTH 0%`, `TERM_LIFE 0%`, `PERSONAL_ACCIDENT 18%`,
   `MOTOR 18%`. (The seed rates are illustrative. Real tax treatment depends on current law.)
4. **Payment frequency** (TERM_LIFE only; all other products are `ANNUAL`):

   | Frequency | Instalments/yr | Instalment = total annual × |
   |---|---|---|
   | ANNUAL | 1 | 1.0000 |
   | HALF_YEARLY | 2 | 0.5100 |
   | QUARTERLY | 4 | 0.2600 |
   | MONTHLY | 12 | 0.0875 |

5. **Ages** are whole years at quote date (computed from DOB in applications).
6. Every calculator returns a `breakdown[]` of `{label, amount}` lines so the UI can show how the premium was built.
7. **Quote validity:** 30 days.
8. **Eligibility failures** at quote time → `422 BUSINESS_RULE_VIOLATION` with a list of reasons. No quote is produced.

---

## 2. Health Insurance (`HEALTH`)

### Input
```js
{
  planType: "INDIVIDUAL" | "FAMILY_FLOATER",
  members: [{ relationship: "SELF"|"SPOUSE"|"SON"|"DAUGHTER"|"FATHER"|"MOTHER", age, preExistingConditions: ["DIABETES"|"HYPERTENSION"|"ASTHMA"|"THYROID"|"HEART_DISEASE"] }],
  sumInsured: 300000 | 500000 | 1000000 | 2500000 | 5000000 | 10000000,
  cityTier: 1 | 2 | 3
}
```

### Eligibility
- INDIVIDUAL: exactly 1 member (any relationship).
- FAMILY_FLOATER: 2–6 members, only SELF/SPOUSE/SON/DAUGHTER, max 2 adults, must include SELF.
- Adult entry age 18–65. Children (SON/DAUGHTER) 0–25.

### Rates
Base annual premium per member at **₹5L sum insured**:

| Age band | 0–17 | 18–25 | 26–35 | 36–45 | 46–55 | 56–60 | 61–65 |
|---|---|---|---|---|---|---|---|
| Base (₹) | 3,000 | 4,500 | 5,500 | 7,500 | 11,000 | 15,500 | 21,000 |

| Sum insured | 3L | 5L | 10L | 25L | 50L | 1Cr |
|---|---|---|---|---|---|---|
| SI factor | 0.75 | 1.00 | 1.45 | 2.00 | 2.50 | 3.00 |

- City tier factor: tier 1 ×1.10, tier 2 ×1.00, tier 3 ×0.90
- Pre-existing condition loading per member: +10% per condition, max +30%
- Floater discount on the sum of members: 2 members 10%, 3 members 15%, 4+ members 20%

### Formula
```
memberPremium = base(age) × siFactor × cityFactor × (1 + pedLoading)
basePremium   = Σ memberPremium × (1 − floaterDiscount)
```

### Riders
| Code | Pricing |
|---|---|
| `OPD_COVER` | ₹1,500 per member |
| `MATERNITY` | ₹6,000 flat (FAMILY_FLOATER with SPOUSE only) |
| `CRITICAL_ILLNESS` | 10% of base premium |
| `ROOM_RENT_WAIVER` | 8% of base premium |

### Worked example
Floater, SELF 34 (HYPERTENSION), SPOUSE 31, SON 6. SI ₹10L, tier 1, rider OPD_COVER.

| Step | SELF | SPOUSE | SON |
|---|---|---|---|
| Base | 5,500 | 5,500 | 3,000 |
| × SI 1.45 | 7,975.00 | 7,975.00 | 4,350.00 |
| × tier 1.10 | 8,772.50 | 8,772.50 | 4,785.00 |
| × PED 1.10 | 9,649.75 | 8,772.50 | 4,785.00 |

Sum 23,207.25 × 0.85 (floater 15%) = **19,726.16** base. OPD 3 × 1,500 = 4,500.
Net = **24,226.16**; tax 0% → total annual **₹24,226.16**.

---

## 3. Personal Accident (`PERSONAL_ACCIDENT`)

### Input
```js
{ age, occupationClass: 1 | 2 | 3 | 4, annualIncome, sumInsured: 500000 | 1000000 | 2500000 | 5000000 | 10000000 }
```
Occupation classes: **1** office/desk work · **2** field work, light manual · **3** heavy manual, drivers, construction ·
**4** mining, explosives, professional athletes, armed forces in combat roles.

### Eligibility
- Age 18–70. Occupation class 4 is **not eligible**.
- Sum insured ≤ 12 × annual income.

### Rates
- Base rate per ₹1,000 SI: class 1 **0.60**, class 2 **0.90**, class 3 **1.50**
- Age loading: 56–65 ×1.25, 66–70 ×1.50

```
basePremium = (sumInsured / 1000) × rate(class) × ageFactor
```

### Riders
| Code | Pricing | Claim benefit (see §8) |
|---|---|---|
| `TEMPORARY_DISABILITY` | 25% of base | 1% of SI per week, max 100 weeks |
| `MEDICAL_EXPENSES` | 15% of base | up to 10% of SI |
| `HOSPITAL_CASH` | ₹1,200 flat | ₹1,000/day, max 30 days |
| `EDUCATION_BENEFIT` | ₹800 flat | ₹50,000 per child on accidental death |

### Worked example
Age 30, class 2, income ₹6L, SI ₹25L, riders HOSPITAL_CASH + TEMPORARY_DISABILITY.
Base = 2,500 × 0.90 = **2,250.00**. Riders = 1,200 + 562.50 = 1,762.50. Net = **4,012.50**.
Tax 18% = 722.25 → total annual **₹4,734.75**.

---

## 4. Term Life (`TERM_LIFE`)

### Input
```js
{ age, gender, smoker: boolean, annualIncome,
  sumAssured: 2500000 | 5000000 | 7500000 | 10000000 | 15000000 | 20000000 | 30000000 | 50000000,
  policyTermYears: 10 | 15 | 20 | 25 | 30 | 35 | 40 }
```

### Eligibility
- Entry age 18–65; age + term ≤ 75. Minimum annual income ₹3L.
- Sum assured ≤ income × multiplier: age 18–34 **25×**, 35–44 **20×**, 45–54 **15×**, 55+ **10×**.

### Rates
Base rate per ₹1,000 sum assured per year:

| Age | 18–25 | 26–30 | 31–35 | 36–40 | 41–45 | 46–50 | 51–55 | 56–65 |
|---|---|---|---|---|---|---|---|---|
| Rate | 0.80 | 0.95 | 1.20 | 1.65 | 2.40 | 3.60 | 5.40 | 8.00 |

- Smoker ×1.60 · Female ×0.90 · Term factor: ≤20 yrs ×1.00, 21–30 ×1.05, >30 ×1.10

```
basePremium = (sumAssured / 1000) × rate(age) × smokerFactor × genderFactor × termFactor
```

### Riders
| Code | Pricing | Benefit |
|---|---|---|
| `ACCIDENTAL_DEATH_BENEFIT` | 0.10 per ₹1,000 of min(SA, 1Cr) | Extra payout = min(SA, 1Cr) on accidental death |
| `WAIVER_OF_PREMIUM` | 5% of base | Future premiums waived on disability (officer-handled) |
| `CRITICAL_ILLNESS` | 1.00 per ₹1,000 of min(SA, 25L) | Lump sum = min(SA, 25L) on CI diagnosis |

### Worked example
Male 30, non-smoker, income ₹12L, SA ₹1Cr, 30 years, MONTHLY, riders ADB + WOP.
Base = 10,000 × 0.95 × 1.05 = **9,975.00**. ADB = 10,000 × 0.10 = 1,000; WOP = 498.75.
Net = **11,473.75**; tax 0% → total annual 11,473.75. Monthly instalment = × 0.0875 = **₹1,003.95**.

---

## 5. Motor (`MOTOR`)

### Input
```js
{ vehicleType: "CAR" | "TWO_WHEELER", make, model, fuelType: "PETROL"|"DIESEL"|"CNG"|"EV",
  engineCC, exShowroomPrice, registrationDate, registrationCityTier: 1|2|3,
  coverType: "COMPREHENSIVE" | "THIRD_PARTY",
  claimFreeYears: 0..5, claimInLastPolicyYear: boolean }
```

### Eligibility
- Vehicle age (from `registrationDate`) ≤ 15 years.

### IDV (Insured Declared Value), COMPREHENSIVE only
| Vehicle age | ≤ 0.5 yr | ≤ 1 | ≤ 2 | ≤ 3 | ≤ 4 | ≤ 5 | > 5 |
|---|---|---|---|---|---|---|---|
| Depreciation | 5% | 15% | 20% | 30% | 40% | 50% | IDV = exShowroom × max(0.10, 0.50 − 0.05 × (floor(age) − 5)) |

`IDV` is the policy's `sumInsured` for motor.

### Third-party premium (fixed)
| Car | ≤1000cc ₹2,094 · 1001–1500cc ₹3,416 · >1500cc ₹7,897 |
|---|---|
| **Two-wheeler** | ≤75cc ₹538 · 76–150cc ₹714 · 151–350cc ₹1,366 · >350cc ₹2,804 |

EV: car uses the 1001–1500cc slab, two-wheeler uses the 76–150cc slab, then TP × 0.85.

### Own-damage (OD) premium, COMPREHENSIVE only
| Car | ≤1000cc 3.127% · 1001–1500cc 3.283% · >1500cc 3.440% of IDV |
|---|---|
| **Two-wheeler** | ≤150cc 1.708% · 151–350cc 1.793% · >350cc 1.879% of IDV |

- City tier factor: tier 1 ×1.05, tier 2 ×1.00, tier 3 ×0.95
- Vehicle age loading: >5 yrs ×1.05, >10 yrs ×1.10
- **NCB** (No Claim Bonus) discount on OD by `claimFreeYears`: 0→0%, 1→20%, 2→25%, 3→35%, 4→45%, 5+→50%.
  NCB = 0% if `claimInLastPolicyYear`.

```
od        = IDV × odRate × cityFactor × ageLoading
odAfterNcb= od × (1 − ncb)
net       = tp + odAfterNcb + addOns
```

### Add-ons
| Code | Pricing | Constraint |
|---|---|---|
| `ZERO_DEP` | 15% of OD (before NCB) | Comprehensive, vehicle age ≤ 5 |
| `ROADSIDE_ASSIST` | ₹499 car / ₹199 two-wheeler | Comprehensive |
| `ENGINE_PROTECT` | 5% of OD (before NCB) | Comprehensive, CAR only |
| `PA_OWNER_DRIVER` | ₹375 flat | Any cover type |

### Worked example
Car, petrol, 1197cc, ex-showroom ₹7,00,000, vehicle age 2.4 yrs, tier 1, comprehensive, 2 claim-free years,
add-ons ZERO_DEP + ROADSIDE_ASSIST.

| Step | Amount |
|---|---|
| IDV = 7,00,000 × (1 − 0.30) | 4,90,000.00 |
| TP (1001–1500cc) | 3,416.00 |
| OD = 4,90,000 × 3.283% = 16,086.70 × 1.05 (tier 1) | 16,891.04 |
| NCB 25% | −4,222.76 |
| OD after NCB | 12,668.28 |
| ZERO_DEP 15% of 16,891.04 | 2,533.66 |
| ROADSIDE_ASSIST | 499.00 |
| **Net** | **19,116.94** |
| Tax 18% | 3,441.05 |
| **Total annual** | **₹22,557.99** |

---

## 6. Underwriting (Policy Service, on submit)

### Pre-checks (fail → `422`, application stays DRAFT)
| Code | Rule |
|---|---|
| `KYC_NOT_VERIFIED` | Proposer's KYC status must be `VERIFIED` |
| `QUOTE_EXPIRED` | Quote must still be valid |
| `INCOMPLETE_APPLICATION` | Required sections are missing |
| `NOMINEES_INVALID` | TERM_LIFE / PA need ≥1 nominee; shares total 100; minors need an appointee |
| `QUOTE_MISMATCH` | Insured ages (from DOB) / smoker status / vehicle data differ from the quote → re-quote |

### Declarations (yes/no unless stated)
| Type | Codes |
|---|---|
| All | `PREVIOUSLY_DECLINED` |
| HEALTH | per member: `HOSPITALIZED_LAST_2_YEARS` |
| TERM_LIFE | `MEDICAL_HISTORY` (heart, cancer, stroke, kidney, diabetes), `TERMINAL_ILLNESS`, `HAZARDOUS_HOBBY` |
| PERSONAL_ACCIDENT | `HAZARDOUS_SPORTS_PROFESSIONAL`, `EXISTING_DISABILITY` |
| MOTOR | `COMMERCIAL_USE`, `CLAIMS_LAST_3_YEARS` (number), `VEHICLE_MODIFIED` |

### Rules
| Code | Outcome | Condition |
|---|---|---|
| `TL_TERMINAL_ILLNESS` | DECLINE | TERMINAL_ILLNESS = yes |
| `PA_HAZARDOUS_SPORTS` | DECLINE | HAZARDOUS_SPORTS_PROFESSIONAL = yes |
| `MOT_COMMERCIAL_USE` | DECLINE | COMMERCIAL_USE = yes |
| `ALL_PREVIOUSLY_DECLINED` | REFER | PREVIOUSLY_DECLINED = yes |
| `TL_HIGH_SUM_ASSURED` | REFER | SA > ₹2Cr |
| `TL_AGE_SUM_ASSURED` | REFER | age > 50 and SA > ₹1Cr |
| `TL_MEDICAL_HISTORY` | REFER | MEDICAL_HISTORY = yes |
| `TL_HAZARDOUS_HOBBY` | REFER | HAZARDOUS_HOBBY = yes |
| `HLT_HEART_DISEASE` | REFER | any member has HEART_DISEASE |
| `HLT_SENIOR_PED` | REFER | any member age > 55 with any PED |
| `HLT_RECENT_HOSPITALIZATION` | REFER | any member HOSPITALIZED_LAST_2_YEARS = yes |
| `PA_HIGH_SUM_INSURED` | REFER | SI > ₹50L |
| `PA_EXISTING_DISABILITY` | REFER | EXISTING_DISABILITY = yes |
| `MOT_OLD_VEHICLE` | REFER | COMPREHENSIVE and vehicle age > 10 |
| `MOT_MANY_CLAIMS` | REFER | CLAIMS_LAST_3_YEARS > 2 |
| `MOT_MODIFIED` | REFER | VEHICLE_MODIFIED = yes |

**Decision:** any DECLINE → `DECLINED` (application `REJECTED`). Otherwise any REFER → `REFERRED` (`UNDER_REVIEW`).
Otherwise `AUTO_APPROVED` (`PAYMENT_PENDING`). All fired rule codes are stored in `underwriting_reasons`.

**Admin decision on REFERRED:** approve with `loadingPercent` 0–100 → `final_premium = quoted_premium × (1 + loading/100)`,
or reject with notes.

---

## 7. Payables, policy dates & instalments

### `/internal/payables`
| Purpose | Payable when | Amount |
|---|---|---|
| `NEW_POLICY` | Application `PAYMENT_PENDING` and not expired, owned by `userId` | `final_premium` |
| `PREMIUM` | TERM_LIFE policy `ACTIVE`/`GRACE`, `next_due_date` ≤ today + 30 days | `premium_amount` |
| `RENEWAL` | Annual product, `ACTIVE`, today ∈ [end_date − 30, end_date] | recalculated renewal premium (§10) |

The Payment Service calls payables on **create** and again on **confirm** to prevent double payment.

### Dates
- `start_date` = the date payment succeeded. `end_date` = start + term years − 1 day (annual products: 1 year).
- TERM_LIFE `next_due_date` = start + 1 frequency interval (12/6/3/1 months). It stops when it would pass `end_date`.
- **Grace period:** MONTHLY 15 days, other frequencies 30 days. Overdue → `GRACE`; grace over → `LAPSED`.
  Cover continues during `GRACE`.
- Application `expires_at` = the quote's `validUntil`, but at least 7 days after approval.

---

## 8. Claims

### General rules
1. Policy status is `ACTIVE` or `GRACE`, or `EXPIRED` if the incident happened inside the policy period.
2. `start_date ≤ incident_date ≤ min(today, end_date)`.
3. The claim is filed within **90 days** of the incident.
4. The claim type is allowed for the insurance type **and** any required rider/add-on/cover type is on the policy.
5. `claimedAmount ≤ cap` (below) and `≤ remainingSumInsured` (`sum_insured − total_claimed_amount`) where applicable.
6. `approvedAmount ≤ claimedAmount`.
7. `UNDER_REVIEW → APPROVED` requires all **required documents** to be uploaded.
8. Death claims are filed by staff on behalf of the nominee. The payee is the nominee.
9. Health: no claims in the first **30 days** of the first policy year unless `typeDetails.isAccident = true`.

### Claim types
| Insurance | Claim type | Requires | Cap | Required documents | Terminates policy |
|---|---|---|---|---|---|
| HEALTH | `HOSPITALIZATION` | – | remaining SI | DISCHARGE_SUMMARY, HOSPITAL_BILL, PRESCRIPTION | no |
| HEALTH | `DAY_CARE` | – | remaining SI | HOSPITAL_BILL, PRESCRIPTION | no |
| PA | `ACCIDENTAL_DEATH` (staff) | – | SI | DEATH_CERTIFICATE, POLICE_REPORT, NOMINEE_ID_PROOF | yes |
| PA | `PERMANENT_DISABILITY` | – | SI | DISABILITY_CERTIFICATE, MEDICAL_REPORT, POLICE_REPORT | yes |
| PA | `TEMPORARY_DISABILITY` | TEMPORARY_DISABILITY | 1% SI × weeks (≤100) | MEDICAL_REPORT, EMPLOYER_LETTER | no |
| PA | `ACCIDENT_MEDICAL_EXPENSES` | MEDICAL_EXPENSES | 10% SI | HOSPITAL_BILL, MEDICAL_REPORT | no |
| PA | `HOSPITAL_CASH` | HOSPITAL_CASH | ₹1,000 × days (≤30) | DISCHARGE_SUMMARY | no |
| TERM_LIFE | `DEATH` (staff) | – | SA | DEATH_CERTIFICATE, NOMINEE_ID_PROOF, MEDICAL_RECORDS | yes |
| TERM_LIFE | `ACCIDENTAL_DEATH_BENEFIT` (staff) | ACCIDENTAL_DEATH_BENEFIT | min(SA, 1Cr) | DEATH_CERTIFICATE, POLICE_REPORT | yes (filed with DEATH) |
| TERM_LIFE | `CRITICAL_ILLNESS` | CRITICAL_ILLNESS | min(SA, 25L) | DIAGNOSIS_REPORT, MEDICAL_RECORDS | no |
| MOTOR | `OWN_DAMAGE` | COMPREHENSIVE | remaining IDV | VEHICLE_PHOTOS, REPAIR_ESTIMATE, DRIVING_LICENSE, RC_COPY | no |
| MOTOR | `THEFT` | COMPREHENSIVE | IDV | FIR, RC_COPY, NON_TRACEABLE_REPORT | yes |
| MOTOR | `THIRD_PARTY` | – | ₹7,50,000 | FIR, DRIVING_LICENSE, RC_COPY | no |

Officer judgment (documented in the claim note, not automated): term-life suicide exclusion in year 1, health pre-existing
condition waiting period, motor depreciation on parts when there is no ZERO_DEP.

Effect on renewal: a settled MOTOR claim in the period resets NCB to 0 at renewal.

---

## 9. Cancellation & refunds

| Situation | Refund of the current period's payment |
|---|---|
| Within **free-look** (15 days from `issued_at`), first policy year, no settled claims | 100% |
| HEALTH / PA / MOTOR after free-look, no settled claims this period | `premium × unusedDays / periodDays × 0.90` (10% admin charge) |
| Any product with a settled claim this period | 0 |
| TERM_LIFE after free-look | 0 (pure term has no surrender value) |

The Policy Service computes `refundAmount` and publishes `policy.cancelled`. The Payment Service executes the refund.

---

## 10. Renewal (HEALTH, PA, MOTOR)

- Window: 30 days before `end_date` up to `end_date`. After that the policy becomes `EXPIRED` and the customer must buy a new one.
- The renewal premium is recalculated with the product's **current** rates (`/internal/premium/calculate`) using the stored
  `quote_input` with updates:
  - HEALTH / PA: every age + 1. **Entry-age maximums do not apply to renewals.**
  - MOTOR: vehicle age recomputed (IDV re-depreciated). `claimFreeYears + 1` (max 5) if there was no settled claim this period,
    otherwise `claimFreeYears = 0` and `claimInLastPolicyYear = true`.
- Same riders/add-ons, except a rider whose constraint now fails (e.g. ZERO_DEP after 5 years) is dropped and the customer is told.
- On payment: `end_date += 1 year`, `quote_input` updated, `total_claimed_amount = 0`, `current_period_payment_id` updated.
