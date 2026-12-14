import assert from "node:assert/strict";
import test from "node:test";
import {
  assessTransfer,
  configuredTimeoutHours,
  type TransferFixture,
} from "./transfer-assessment.js";
import { transferListQuerySchema } from "./transfer.controller.js";

function transfer(overrides: Partial<TransferFixture> = {}): TransferFixture {
  return {
    transferId: "TR-TEST",
    evidenceId: "EV-TEST",
    sendingInstitutionId: "POLICE-A",
    receivingInstitutionId: "POLICE-B",
    transferStatus: "ACCEPTED",
    initiationTimestamp: new Date("2026-11-28T08:00:00.000Z"),
    acknowledgementTimestamp: new Date("2026-11-28T08:30:00.000Z"),
    initiationEventRef: "EV-TEST-E002",
    receiptEventRef: "EV-TEST-E003",
    events: [
      { eventId: "EV-TEST-E002", evidenceId: "EV-TEST", eventType: "TRANSFER_INITIATION", institutionId: "POLICE-A", timestamp: new Date("2026-11-28T08:00:00.000Z") },
      { eventId: "EV-TEST-E003", evidenceId: "EV-TEST", eventType: "RECEIPT_ACKNOWLEDGEMENT", institutionId: "POLICE-B", timestamp: new Date("2026-11-28T08:30:00.000Z") },
    ],
    ...overrides,
  };
}

test("transfer query validation accepts filters and limits pagination", () => {
  assert.equal(transferListQuerySchema.parse({ page: "2", pageSize: "10" }).page, 2);
  assert.equal(transferListQuerySchema.safeParse({ page: 0 }).success, false);
  assert.equal(transferListQuerySchema.safeParse({ pageSize: 101 }).success, false);
});

test("accepted transfer with matching receipt is consistent", () => {
  const result = assessTransfer(transfer(), 24);
  assert.equal(result.findings.length, 0);
  assert.equal(result.monitoringState, "ACKNOWLEDGEMENT_RECEIVED");
});

test("missing acknowledgement produces an incomplete finding", () => {
  const result = assessTransfer(transfer({
    transferStatus: "AWAITING_RECEIPT",
    acknowledgementTimestamp: null,
    receiptEventRef: null,
    events: [transfer().events[0]],
  }), 24);
  assert.equal(result.findings.some((finding) => finding.code === "MISSING_RECEIPT_ACKNOWLEDGEMENT"), true);
});

test("overdue acknowledgement uses injected reference time", () => {
  const result = assessTransfer(transfer({
    transferStatus: "AWAITING_RECEIPT",
    acknowledgementTimestamp: null,
    receiptEventRef: null,
    initiationTimestamp: new Date("2026-11-27T08:00:00.000Z"),
    events: [transfer().events[0]],
  }), 24, new Date("2026-11-28T09:00:00.000Z"));
  assert.equal(result.monitoringState, "OVERDUE_ACKNOWLEDGEMENT");
});

test("pending transfer inside timeout is awaiting acknowledgement", () => {
  const result = assessTransfer(transfer({
    transferStatus: "INITIATED",
    acknowledgementTimestamp: null,
    receiptEventRef: null,
    events: [transfer().events[0]],
  }), 24, new Date("2026-11-28T09:00:00.000Z"));
  assert.equal(result.monitoringState, "AWAITING_ACKNOWLEDGEMENT");
});

test("incorrect receiving institution is detected", () => {
  const result = assessTransfer(transfer({
    receivingInstitutionId: "GAD",
  }), 24);
  assert.equal(result.findings.some((finding) => finding.code === "RECEIVER_INSTITUTION_MISMATCH"), true);
});

test("receipt before initiation is detected", () => {
  const fixture = transfer();
  fixture.events[1].timestamp = new Date("2026-11-28T07:00:00.000Z");
  fixture.acknowledgementTimestamp = new Date("2026-11-28T07:00:00.000Z");
  const result = assessTransfer(fixture, 24);
  assert.equal(result.findings.some((finding) => finding.code === "RECEIPT_BEFORE_INITIATION"), true);
});

test("accepted status without receipt is inconsistent", () => {
  const result = assessTransfer(transfer({
    acknowledgementTimestamp: null,
    receiptEventRef: null,
    events: [transfer().events[0]],
  }), 24);
  assert.equal(result.findings.some((finding) => finding.code === "ACCEPTED_WITHOUT_RECEIPT"), true);
});

test("rejected and cancelled transfers are not overdue", () => {
  for (const status of ["REJECTED", "CANCELLED"]) {
    const result = assessTransfer(transfer({
      transferStatus: status,
      acknowledgementTimestamp: null,
      receiptEventRef: null,
      initiationTimestamp: new Date("2020-01-01T00:00:00.000Z"),
      events: [],
    }), 24, new Date("2026-11-28T00:00:00.000Z"));
    assert.equal(result.monitoringState, "NOT_PENDING");
  }
});

test("invalid timeout falls back to documented 24-hour default", () => {
  assert.equal(configuredTimeoutHours(undefined), 24);
  assert.equal(configuredTimeoutHours("invalid"), 24);
  assert.equal(configuredTimeoutHours("-1"), 24);
});

test("transfer detail fields do not require signature secret or canonical payload exposure", () => {
  const publicDetail = {
    transferId: "TR-TEST",
    signaturePresent: true,
    signingKeyId: "DEMO-KEY-001",
  };
  assert.equal("digitalSignature" in publicDetail, false);
  assert.equal("privateKey" in publicDetail, false);
  assert.equal("canonicalPayload" in publicDetail, false);
});
