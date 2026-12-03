-- CreateEnum
CREATE TYPE "InsuranceType" AS ENUM ('HEALTH', 'PERSONAL_ACCIDENT', 'TERM_LIFE', 'MOTOR');

-- CreateEnum
CREATE TYPE "PaymentFrequency" AS ENUM ('ANNUAL', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('DRAFT', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'REJECTED', 'COMPLETED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "UnderwritingDecision" AS ENUM ('AUTO_APPROVED', 'REFERRED', 'DECLINED');

-- CreateEnum
CREATE TYPE "PolicyStatus" AS ENUM ('ACTIVE', 'GRACE', 'LAPSED', 'CANCELLED', 'EXPIRED', 'CLAIMED');

-- CreateTable
CREATE TABLE "policy_applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_number" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "user_email" TEXT NOT NULL,
    "user_name" TEXT NOT NULL,
    "quote_id" TEXT NOT NULL,
    "product_code" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "insurance_type" "InsuranceType" NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "sum_insured" DECIMAL(14,2) NOT NULL,
    "policy_term_years" SMALLINT NOT NULL,
    "payment_frequency" "PaymentFrequency" NOT NULL,
    "quoted_premium" DECIMAL(12,2) NOT NULL,
    "loading_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "final_premium" DECIMAL(12,2) NOT NULL,
    "quote_snapshot" JSONB NOT NULL,
    "proposer_details" JSONB,
    "insured_details" JSONB,
    "declarations" JSONB,
    "underwriting_decision" "UnderwritingDecision",
    "underwriting_reasons" JSONB NOT NULL DEFAULT '[]',
    "decision_notes" TEXT,
    "decided_by" UUID,
    "submitted_at" TIMESTAMPTZ,
    "decided_at" TIMESTAMPTZ,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "policy_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "policy_number" TEXT NOT NULL,
    "application_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "user_email" TEXT NOT NULL,
    "user_name" TEXT NOT NULL,
    "product_code" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "insurance_type" "InsuranceType" NOT NULL,
    "status" "PolicyStatus" NOT NULL DEFAULT 'ACTIVE',
    "sum_insured" DECIMAL(14,2) NOT NULL,
    "premium_amount" DECIMAL(12,2) NOT NULL,
    "payment_frequency" "PaymentFrequency" NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "next_due_date" DATE,
    "coverage_details" JSONB NOT NULL,
    "riders" JSONB NOT NULL DEFAULT '[]',
    "quote_input" JSONB NOT NULL,
    "claim_types" JSONB NOT NULL DEFAULT '[]',
    "total_claimed_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "current_period_payment_id" TEXT,
    "renewal_count" INTEGER NOT NULL DEFAULT 0,
    "document_blob_path" TEXT,
    "issued_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ,
    "cancellation_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nominees" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "application_id" UUID,
    "policy_id" UUID,
    "full_name" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "share_percent" DECIMAL(5,2) NOT NULL,
    "appointee_name" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "nominees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "policy_id" UUID NOT NULL,
    "event_type" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policy_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processed_events" (
    "event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "processed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_events_pkey" PRIMARY KEY ("event_id")
);

-- CreateTable
CREATE TABLE "counters" (
    "id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "counters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "policy_applications_application_number_key" ON "policy_applications"("application_number");

-- CreateIndex
CREATE INDEX "policy_applications_user_id_idx" ON "policy_applications"("user_id");

-- CreateIndex
CREATE INDEX "policy_applications_status_idx" ON "policy_applications"("status");

-- CreateIndex
CREATE UNIQUE INDEX "policies_policy_number_key" ON "policies"("policy_number");

-- CreateIndex
CREATE UNIQUE INDEX "policies_application_id_key" ON "policies"("application_id");

-- CreateIndex
CREATE INDEX "policies_user_id_idx" ON "policies"("user_id");

-- CreateIndex
CREATE INDEX "policies_status_idx" ON "policies"("status");

-- CreateIndex
CREATE INDEX "nominees_application_id_idx" ON "nominees"("application_id");

-- CreateIndex
CREATE INDEX "nominees_policy_id_idx" ON "nominees"("policy_id");

-- CreateIndex
CREATE INDEX "policy_events_policy_id_idx" ON "policy_events"("policy_id");

-- AddForeignKey
ALTER TABLE "policies" ADD CONSTRAINT "policies_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "policy_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nominees" ADD CONSTRAINT "nominees_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "policy_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nominees" ADD CONSTRAINT "nominees_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_events" ADD CONSTRAINT "policy_events_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
