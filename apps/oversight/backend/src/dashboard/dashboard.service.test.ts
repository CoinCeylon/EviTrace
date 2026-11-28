import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAlertSummary,
  buildVerificationSummary,
  type VerificationCountRow,
} from "./dashboard.service.js";

test("verification summary distinguishes successful, failed and unavailable checks", () => {
  const blockchainRows: VerificationCountRow[] = [
    { verificationResult: "CONFIRMED", confirmationStatus: "CONFIRMED", count: 2 },
    { verificationResult: "MISMATCH", count: 1 },
    { verificationResult: "PENDING", count: 3 },
  ];
  const signatureRows: VerificationCountRow[] = [
    { verificationResult: "VALID", count: 4 },
    { verificationResult: "INVALID", count: 1 },
    { verificationResult: "UNABLE_TO_VERIFY", count: 2 },
  ];

  const result = buildVerificationSummary(blockchainRows, signatureRows);
  assert.deepEqual(result.blockchain, {
    total: 6,
    successful: 2,
    failed: 1,
    unavailable: 3,
  });
  assert.deepEqual(result.signatures, {
    total: 7,
    successful: 4,
    failed: 1,
    unavailable: 2,
  });
});

test("empty alert summary does not imply integrity", () => {
  const summary = buildAlertSummary([], [], 0);
  assert.equal(summary.totalOpen, 0);
  assert.equal(summary.bySeverity.CRITICAL, 0);
  assert.equal(summary.bySeverity.HIGH, 0);
  assert.equal(summary.bySeverity.MEDIUM, 0);
  assert.equal(summary.bySeverity.LOW, 0);
  assert.match(summary.noAlertsDetectionNotice, /does not establish evidence integrity/i);
});
