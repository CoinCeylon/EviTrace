-- CreateEnum
CREATE TYPE "InstitutionKeyStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "SignatureAlgorithm" AS ENUM ('ED25519', 'HMAC_SHA256', 'UNSPECIFIED');

-- CreateEnum
CREATE TYPE "EvidenceWorkflowStatus" AS ENUM ('REGISTERED', 'IN_TRANSIT', 'AWAITING_RECEIPT', 'RECEIVED', 'UNDER_EXAMINATION', 'EXAMINATION_COMPLETE', 'REPORTED', 'STATUS_UNKNOWN');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('EVIDENCE_REGISTRATION', 'TRANSFER_INITIATION', 'RECEIPT_ACKNOWLEDGEMENT', 'TRANSFER_REJECTION', 'EXAMINATION_START', 'EXAMINATION_COMPLETION', 'REPORT_ISSUANCE');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('INITIATED', 'SUBMITTED', 'AWAITING_RECEIPT', 'ACCEPTED', 'REJECTED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BlockchainVerificationResult" AS ENUM ('PENDING', 'CONFIRMED', 'MISMATCH', 'FAILED', 'NOT_FOUND', 'UNABLE_TO_VERIFY');

-- CreateEnum
CREATE TYPE "BlockchainConfirmationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'NOT_CONFIRMED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "SignatureVerificationResult" AS ENUM ('VALID', 'INVALID', 'UNKNOWN_KEY', 'REVOKED_KEY', 'EXPIRED_KEY', 'UNABLE_TO_VERIFY');

-- CreateEnum
CREATE TYPE "AlertCategory" AS ENUM ('MISSING_ACKNOWLEDGEMENT', 'INVALID_SIGNATURE', 'HASH_MISMATCH', 'INVALID_EVENT_SEQUENCE', 'BLOCKCHAIN_MISMATCH', 'UNKNOWN_SIGNING_KEY');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('DETECTED', 'ASSIGNED', 'UNDER_REVIEW', 'RESOLVED', 'ESCALATED');

-- CreateEnum
CREATE TYPE "AlertReviewAction" AS ENUM ('ASSIGN', 'REQUEST_INFORMATION', 'ESCALATE', 'RESOLVE', 'REOPEN', 'NOTE');

-- CreateEnum
CREATE TYPE "OversightReportType" AS ENUM ('AUDIT_REPORT', 'CUSTODY_REPORT', 'INCONSISTENCY_REPORT', 'COMPLIANCE_REPORT');

-- AlterTable
ALTER TABLE "institutions" ADD COLUMN     "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "institution_keys" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    "algorithm" "SignatureAlgorithm" NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "status" "InstitutionKeyStatus" NOT NULL DEFAULT 'ACTIVE',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "institution_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence_indexes" (
    "evidenceId" TEXT NOT NULL,
    "caseId" TEXT,
    "evidenceType" TEXT,
    "registeringInstitutionId" TEXT NOT NULL,
    "currentCustodianId" TEXT,
    "workflowStatus" "EvidenceWorkflowStatus" NOT NULL DEFAULT 'STATUS_UNKNOWN',
    "registrationTimestamp" TIMESTAMP(3) NOT NULL,
    "latestEventId" TEXT,
    "provenance" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evidence_indexes_pkey" PRIMARY KEY ("evidenceId")
);

-- CreateTable
CREATE TABLE "event_indexes" (
    "eventId" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "eventType" "EventType" NOT NULL,
    "institutionId" TEXT NOT NULL,
    "actorRef" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "sequenceNumber" INTEGER NOT NULL,
    "previousEventHash" TEXT,
    "currentEventHash" TEXT NOT NULL,
    "digitalSignature" TEXT NOT NULL,
    "signatureAlgorithm" "SignatureAlgorithm" NOT NULL,
    "signingKeyId" TEXT,
    "canonicalPayload" JSONB NOT NULL,
    "cardanoTransactionRef" TEXT,
    "sourceInstitutionId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_indexes_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "transfer_indexes" (
    "transferId" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "sendingInstitutionId" TEXT NOT NULL,
    "receivingInstitutionId" TEXT NOT NULL,
    "initiationTimestamp" TIMESTAMP(3) NOT NULL,
    "acknowledgementTimestamp" TIMESTAMP(3),
    "transferStatus" "TransferStatus" NOT NULL,
    "initiationEventRef" TEXT,
    "receiptEventRef" TEXT,
    "sourceReferences" JSONB,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transfer_indexes_pkey" PRIMARY KEY ("transferId")
);

-- CreateTable
CREATE TABLE "blockchain_verifications" (
    "verificationId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "blockchainNetwork" TEXT NOT NULL,
    "transactionRef" TEXT,
    "expectedCommitment" TEXT,
    "observedCommitment" TEXT,
    "verificationResult" "BlockchainVerificationResult" NOT NULL DEFAULT 'PENDING',
    "confirmationStatus" "BlockchainConfirmationStatus" NOT NULL DEFAULT 'UNKNOWN',
    "checkedTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blockchain_verifications_pkey" PRIMARY KEY ("verificationId")
);

-- CreateTable
CREATE TABLE "signature_verifications" (
    "verificationId" TEXT NOT NULL,
    "eventId" TEXT,
    "reportId" TEXT,
    "institutionKeyId" TEXT,
    "algorithm" "SignatureAlgorithm" NOT NULL,
    "verificationResult" "SignatureVerificationResult" NOT NULL,
    "reason" TEXT,
    "checkedTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signature_verifications_pkey" PRIMARY KEY ("verificationId")
);

-- CreateTable
CREATE TABLE "alerts" (
    "alertId" TEXT NOT NULL,
    "category" "AlertCategory" NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "evidenceId" TEXT,
    "eventId" TEXT,
    "transferId" TEXT,
    "institutionId" TEXT,
    "detectionTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "description" TEXT NOT NULL,
    "supportingDetails" JSONB,
    "status" "AlertStatus" NOT NULL DEFAULT 'DETECTED',
    "assignedReviewerId" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("alertId")
);

-- CreateTable
CREATE TABLE "alert_reviews" (
    "reviewId" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "action" "AlertReviewAction" NOT NULL,
    "notes" TEXT,
    "previousStatus" "AlertStatus" NOT NULL,
    "newStatus" "AlertStatus" NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_reviews_pkey" PRIMARY KEY ("reviewId")
);

-- CreateTable
CREATE TABLE "oversight_reports" (
    "reportId" TEXT NOT NULL,
    "reportType" "OversightReportType" NOT NULL,
    "scope" TEXT NOT NULL,
    "evidenceId" TEXT,
    "generatedByUserId" TEXT NOT NULL,
    "generationTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verificationSummary" JSONB NOT NULL,
    "reportLimitations" TEXT NOT NULL,
    "secureFileReference" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "oversight_reports_pkey" PRIMARY KEY ("reportId")
);

-- CreateIndex
CREATE INDEX "institution_keys_institutionId_status_idx" ON "institution_keys"("institutionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "institution_keys_institutionId_keyVersion_key" ON "institution_keys"("institutionId", "keyVersion");

-- CreateIndex
CREATE INDEX "evidence_indexes_registeringInstitutionId_registrationTimes_idx" ON "evidence_indexes"("registeringInstitutionId", "registrationTimestamp");

-- CreateIndex
CREATE INDEX "evidence_indexes_currentCustodianId_workflowStatus_idx" ON "evidence_indexes"("currentCustodianId", "workflowStatus");

-- CreateIndex
CREATE INDEX "evidence_indexes_isDemo_registrationTimestamp_idx" ON "evidence_indexes"("isDemo", "registrationTimestamp");

-- CreateIndex
CREATE INDEX "event_indexes_evidenceId_timestamp_idx" ON "event_indexes"("evidenceId", "timestamp");

-- CreateIndex
CREATE INDEX "event_indexes_institutionId_timestamp_idx" ON "event_indexes"("institutionId", "timestamp");

-- CreateIndex
CREATE INDEX "event_indexes_sourceInstitutionId_timestamp_idx" ON "event_indexes"("sourceInstitutionId", "timestamp");

-- CreateIndex
CREATE INDEX "event_indexes_isDemo_timestamp_idx" ON "event_indexes"("isDemo", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "event_indexes_evidenceId_sequenceNumber_key" ON "event_indexes"("evidenceId", "sequenceNumber");

-- CreateIndex
CREATE INDEX "transfer_indexes_evidenceId_initiationTimestamp_idx" ON "transfer_indexes"("evidenceId", "initiationTimestamp");

-- CreateIndex
CREATE INDEX "transfer_indexes_receivingInstitutionId_transferStatus_idx" ON "transfer_indexes"("receivingInstitutionId", "transferStatus");

-- CreateIndex
CREATE INDEX "transfer_indexes_isDemo_initiationTimestamp_idx" ON "transfer_indexes"("isDemo", "initiationTimestamp");

-- CreateIndex
CREATE INDEX "blockchain_verifications_eventId_checkedTimestamp_idx" ON "blockchain_verifications"("eventId", "checkedTimestamp");

-- CreateIndex
CREATE INDEX "blockchain_verifications_verificationResult_confirmationSta_idx" ON "blockchain_verifications"("verificationResult", "confirmationStatus");

-- CreateIndex
CREATE INDEX "signature_verifications_eventId_checkedTimestamp_idx" ON "signature_verifications"("eventId", "checkedTimestamp");

-- CreateIndex
CREATE INDEX "signature_verifications_institutionKeyId_verificationResult_idx" ON "signature_verifications"("institutionKeyId", "verificationResult");

-- CreateIndex
CREATE INDEX "signature_verifications_verificationResult_checkedTimestamp_idx" ON "signature_verifications"("verificationResult", "checkedTimestamp");

-- CreateIndex
CREATE INDEX "alerts_status_severity_detectionTimestamp_idx" ON "alerts"("status", "severity", "detectionTimestamp");

-- CreateIndex
CREATE INDEX "alerts_category_detectionTimestamp_idx" ON "alerts"("category", "detectionTimestamp");

-- CreateIndex
CREATE INDEX "alerts_evidenceId_detectionTimestamp_idx" ON "alerts"("evidenceId", "detectionTimestamp");

-- CreateIndex
CREATE INDEX "alerts_institutionId_status_idx" ON "alerts"("institutionId", "status");

-- CreateIndex
CREATE INDEX "alerts_isDemo_detectionTimestamp_idx" ON "alerts"("isDemo", "detectionTimestamp");

-- CreateIndex
CREATE INDEX "alert_reviews_alertId_timestamp_idx" ON "alert_reviews"("alertId", "timestamp");

-- CreateIndex
CREATE INDEX "alert_reviews_reviewerId_timestamp_idx" ON "alert_reviews"("reviewerId", "timestamp");

-- CreateIndex
CREATE INDEX "oversight_reports_evidenceId_generationTimestamp_idx" ON "oversight_reports"("evidenceId", "generationTimestamp");

-- CreateIndex
CREATE INDEX "oversight_reports_generatedByUserId_generationTimestamp_idx" ON "oversight_reports"("generatedByUserId", "generationTimestamp");

-- CreateIndex
CREATE INDEX "oversight_reports_reportType_generationTimestamp_idx" ON "oversight_reports"("reportType", "generationTimestamp");

-- AddForeignKey
ALTER TABLE "institution_keys" ADD CONSTRAINT "institution_keys_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_indexes" ADD CONSTRAINT "evidence_indexes_registeringInstitutionId_fkey" FOREIGN KEY ("registeringInstitutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_indexes" ADD CONSTRAINT "evidence_indexes_currentCustodianId_fkey" FOREIGN KEY ("currentCustodianId") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_indexes" ADD CONSTRAINT "event_indexes_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "evidence_indexes"("evidenceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_indexes" ADD CONSTRAINT "event_indexes_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_indexes" ADD CONSTRAINT "event_indexes_signingKeyId_fkey" FOREIGN KEY ("signingKeyId") REFERENCES "institution_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_indexes" ADD CONSTRAINT "event_indexes_sourceInstitutionId_fkey" FOREIGN KEY ("sourceInstitutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_indexes" ADD CONSTRAINT "transfer_indexes_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "evidence_indexes"("evidenceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_indexes" ADD CONSTRAINT "transfer_indexes_sendingInstitutionId_fkey" FOREIGN KEY ("sendingInstitutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_indexes" ADD CONSTRAINT "transfer_indexes_receivingInstitutionId_fkey" FOREIGN KEY ("receivingInstitutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blockchain_verifications" ADD CONSTRAINT "blockchain_verifications_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "event_indexes"("eventId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_verifications" ADD CONSTRAINT "signature_verifications_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "event_indexes"("eventId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_verifications" ADD CONSTRAINT "signature_verifications_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "oversight_reports"("reportId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_verifications" ADD CONSTRAINT "signature_verifications_institutionKeyId_fkey" FOREIGN KEY ("institutionKeyId") REFERENCES "institution_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "evidence_indexes"("evidenceId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "event_indexes"("eventId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "transfer_indexes"("transferId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_assignedReviewerId_fkey" FOREIGN KEY ("assignedReviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_reviews" ADD CONSTRAINT "alert_reviews_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "alerts"("alertId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_reviews" ADD CONSTRAINT "alert_reviews_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oversight_reports" ADD CONSTRAINT "oversight_reports_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "evidence_indexes"("evidenceId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oversight_reports" ADD CONSTRAINT "oversight_reports_generatedByUserId_fkey" FOREIGN KEY ("generatedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
