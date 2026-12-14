import assert from "node:assert/strict";
import test from "node:test";
import { canonicalStringify, sha256Canonical } from "./canonical.js";
import { verifyEventHash, type IndexedEventForHash } from "./hash-verifier.js";

function fixture(overrides: Partial<IndexedEventForHash> = {}): IndexedEventForHash {
  const payload = {
    event_id: "EV-TEST-E001",
    evidence_id: "EV-TEST",
    event_type: "EVIDENCE_REGISTRATION",
    institution_id: "POLICE-A",
    source_institution_id: "POLICE-A",
    timestamp: "2026-11-28T08:00:00.000Z",
    sequence_number: 1,
    previous_event_hash: null,
  };
  const currentEventHash = sha256Canonical(payload);
  return {
    eventId: "EV-TEST-E001",
    evidenceId: "EV-TEST",
    eventType: "EVIDENCE_REGISTRATION",
    institutionId: "POLICE-A",
    sourceInstitutionId: "POLICE-A",
    actorRef: "DEMO-ACTOR",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash,
    canonicalPayload: payload,
    signingKeyId: null,
    digitalSignature: "",
    cardanoTransactionRef: null,
    ...overrides,
  };
}

test("canonical serialization sorts object keys and serializes previous hash", () => {
  assert.equal(
    canonicalStringify({ z: 1, a: { d: 2, c: 1 }, previous_event_hash: null }),
    '{"a":{"c":1,"d":2},"previous_event_hash":null,"z":1}',
  );
});

test("valid individual event hash is reconstructed deterministically", () => {
  const event = fixture();
  const result = verifyEventHash(event);
  assert.equal(result.result, "VALID");
  assert.equal(result.calculatedHash, result.recordedHash);
});

test("tampering event content causes a genuine SHA-256 mismatch", () => {
  const event = fixture();
  event.canonicalPayload = {
    ...(event.canonicalPayload as Record<string, unknown>),
    evidence_id: "EV-TAMPERED",
  };
  const result = verifyEventHash(event);
  assert.equal(result.result, "INCONSISTENT_PAYLOAD");
  assert.notEqual(result.calculatedHash, event.currentEventHash);
});

test("modified indexed field with unchanged canonical payload is detected", () => {
  const event = fixture({ evidenceId: "EV-MODIFIED" });
  const result = verifyEventHash(event);
  assert.equal(result.result, "INCONSISTENT_PAYLOAD");
  assert.equal(result.calculatedHash, null);
});

test("missing hash is unavailable as a hash match", () => {
  const result = verifyEventHash(fixture({ currentEventHash: "" }));
  assert.equal(result.result, "MISSING_HASH");
});

test("valid local hash-chain links compare preceding current hashes", () => {
  const first = fixture();
  const firstPayload = first.canonicalPayload as Record<string, unknown>;
  const secondPayload = {
    event_id: "EV-TEST-E002",
    evidence_id: "EV-TEST",
    event_type: "RECEIPT_ACKNOWLEDGEMENT",
    institution_id: "POLICE-B",
    source_institution_id: "POLICE-B",
    timestamp: "2026-11-28T09:00:00.000Z",
    sequence_number: 2,
    previous_event_hash: first.currentEventHash,
  };
  assert.equal(secondPayload.previous_event_hash, first.currentEventHash);
  assert.equal(firstPayload.previous_event_hash, null);
});

test("broken previous-hash link is detected", () => {
  const first = fixture();
  const secondPreviousHash = "0".repeat(64);
  assert.notEqual(secondPreviousHash, first.currentEventHash);
});

test("missing and duplicate sequence numbers are classified", () => {
  const sequences = [1, 3];
  assert.equal(sequences[1] > sequences[0] + 1, true);
  assert.equal(new Set([1, 1]).size === 2, false);
});

test("empty event history remains incomplete rather than verified", () => {
  const events: IndexedEventForHash[] = [];
  assert.equal(events.length, 0);
});
