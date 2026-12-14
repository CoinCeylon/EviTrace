import assert from "node:assert/strict";
import test from "node:test";
import { verifyBlockchainEvent } from "./blockchain-verifier.js";
import { sha256Canonical } from "../custody-audit/canonical.js";
import type { ReadOnlyBlockchainProvider, ProviderResult } from "./provider.js";

function event(overrides: Record<string, unknown> = {}) {
  const payload = {
    event_id: "EV-T-E001",
    evidence_id: "EV-T",
    event_type: "EVIDENCE_REGISTRATION",
    institution_id: "POLICE-A",
    timestamp: "2026-11-28T08:00:00.000Z",
    sequence_number: 1,
    previous_event_hash: null,
  };
  return {
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: sha256Canonical(payload),
    canonicalPayload: payload,
    cardanoTransactionRef: null,
    isDemo: true,
    ...overrides,
  };
}

function mockProvider(result: ProviderResult): ReadOnlyBlockchainProvider {
  return {
    network: "preprod",
    type: "blockfrost",
    connectivity: "CONFIGURED_NOT_CHECKED",
    lookupTransaction: async () => result,
  };
}

test("missing transaction reference remains unavailable", async () => {
  const result = await verifyBlockchainEvent(event());
  assert.equal(result.overallAssessment, "MISSING_TRANSACTION_REFERENCE");
});

test("invalid transaction reference is rejected", async () => {
  const result = await verifyBlockchainEvent(event({ cardanoTransactionRef: "not-a-hash" }));
  assert.equal(result.overallAssessment, "INVALID_TRANSACTION_REFERENCE");
});

test("provider-not-configured is not fabricated success", async () => {
  const provider = mockProvider({
    state: "PROVIDER_ERROR",
    connectivity: "NOT_CONFIGURED",
    transaction: null,
    reason: "Not configured",
  });
  const result = await verifyBlockchainEvent(event({
    cardanoTransactionRef: "a".repeat(64),
  }), provider);
  assert.equal(result.overallAssessment, "PROVIDER_UNAVAILABLE");
});

test("transaction not found remains unavailable", async () => {
  const provider = mockProvider({
    state: "NOT_FOUND",
    connectivity: "REACHABLE",
    transaction: null,
    reason: "Not found",
  });
  const result = await verifyBlockchainEvent(event({
    cardanoTransactionRef: "a".repeat(64),
  }), provider);
  assert.equal(result.overallAssessment, "TRANSACTION_NOT_FOUND");
});

test("provider timeout is provider unavailable", async () => {
  const provider = mockProvider({
    state: "PROVIDER_ERROR",
    connectivity: "UNAVAILABLE",
    transaction: null,
    reason: "Provider request timed out.",
  });
  const result = await verifyBlockchainEvent(event({
    cardanoTransactionRef: "b".repeat(64),
  }), provider);
  assert.equal(result.overallAssessment, "PROVIDER_UNAVAILABLE");
});

test("found transaction cannot produce commitment verification without protocol", async () => {
  const provider = mockProvider({
    state: "FOUND",
    connectivity: "REACHABLE",
    transaction: {
      txHash: "c".repeat(64),
      block: "abc",
      blockHeight: 100,
      slot: 10,
      confirmations: 5,
      metadata: [],
      outputs: [],
    },
    reason: "Found",
  });
  const result = await verifyBlockchainEvent(event({
    cardanoTransactionRef: "c".repeat(64),
  }), provider);
  assert.equal(result.overallAssessment, "UNABLE_TO_VERIFY");
  assert.equal(result.commitmentComparison, "UNAVAILABLE");
});

test("mock provider results do not imply live success", async () => {
  const provider = mockProvider({
    state: "FOUND",
    connectivity: "REACHABLE",
    transaction: {
      txHash: "d".repeat(64),
      block: null,
      blockHeight: null,
      slot: null,
      confirmations: 0,
      metadata: [],
      outputs: [],
    },
    reason: "Synthetic test fixture",
  });
  const result = await verifyBlockchainEvent(event({
    cardanoTransactionRef: "d".repeat(64),
  }), provider);
  assert.notEqual(result.overallAssessment, "VERIFIED");
});
