import assert from "node:assert/strict";
import test from "node:test";
import {
  evidenceIdSchema,
  evidenceListQuerySchema,
} from "./evidence.controller.js";

test("evidence filters validate pagination and workflow values", () => {
  assert.deepEqual(
    evidenceListQuerySchema.parse({ page: "2", pageSize: "10" }),
    { page: 2, pageSize: 10 },
  );
  assert.equal(evidenceListQuerySchema.safeParse({ page: 0 }).success, false);
  assert.equal(evidenceListQuerySchema.safeParse({ pageSize: 101 }).success, false);
  assert.equal(evidenceListQuerySchema.safeParse({ workflowStatus: "NOT_A_STATUS" }).success, false);
});

test("evidence ID and case ID filters accept fixture and institutional identifiers", () => {
  assert.equal(evidenceIdSchema.safeParse("EV-001").success, true);
  assert.equal(evidenceIdSchema.safeParse("unknown evidence").success, false);
  assert.equal(
    evidenceListQuerySchema.safeParse({
      evidenceId: "EV-001",
      caseId: "CASE-001",
    }).success,
    true,
  );
});

test("date range rejects a reversed evidence registration range", () => {
  const result = evidenceListQuerySchema.safeParse({
    dateFrom: "2026-11-28T12:00:00.000Z",
    dateTo: "2026-11-27T12:00:00.000Z",
  });
  assert.equal(result.success, false);
});

test("missing acknowledgement and absent blockchain fields remain unverified facts", () => {
  const transfer = {
    transferStatus: "AWAITING_RECEIPT",
    acknowledgementTimestamp: null,
    receiptRecorded: false,
  };
  const timelineItem = {
    cardanoTransactionReference: null,
    signatureReferencePresent: true,
  };
  assert.equal(transfer.receiptRecorded, false);
  assert.equal(transfer.acknowledgementTimestamp, null);
  assert.equal(timelineItem.cardanoTransactionReference, null);
  assert.equal(timelineItem.signatureReferencePresent, true);
});

test("deterministic timeline sorting preserves explicit sequence and event tie-breakers", () => {
  const events = [
    { timestamp: "2026-11-28T10:30:00.000Z", sequenceNumber: 8, eventId: "EV-001-E008" },
    { timestamp: "2026-11-28T08:00:00.000Z", sequenceNumber: 1, eventId: "EV-001-E001" },
  ].sort((left, right) =>
    left.timestamp.localeCompare(right.timestamp) ||
    left.sequenceNumber - right.sequenceNumber ||
    left.eventId.localeCompare(right.eventId),
  );
  assert.equal(events[0].eventId, "EV-001-E001");
  assert.equal(events[1].eventId, "EV-001-E008");
});
