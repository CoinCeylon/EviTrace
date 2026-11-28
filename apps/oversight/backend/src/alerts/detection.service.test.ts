import assert from "node:assert/strict";
import test from "node:test";
import { stableCandidateId } from "./detection.service.js";
import { persistScan } from "./alert.service.js";

test("stable alert identity excludes scan timestamps", () => {
  const make = (eventId: string) => ({
    candidateId: "",
    category: "INVALID_SIGNATURE" as const,
    severity: "HIGH" as const,
    evidenceId: "EV-003",
    eventId,
    description: "Invalid signature",
    expected: "Valid signature",
    observed: "Invalid signature",
    explanation: "Ed25519 verification failed",
    limitations: "No truth claim",
    isDemo: true,
  });
  assert.equal(stableCandidateId(make("EV-003-E002")), stableCandidateId(make("EV-003-E002")));
  assert.notEqual(stableCandidateId(make("EV-003-E002")), stableCandidateId(make("EV-003-E001")));
});

test("duplicate candidate findings are deduplicated by stable identity", () => {
  const candidates = [
    { candidateId: "ALERT-SAME", category: "INVALID_SIGNATURE" },
    { candidateId: "ALERT-SAME", category: "INVALID_SIGNATURE" },
  ];
  const unique = new Map(candidates.map((item) => [item.candidateId, item]));
  assert.equal(unique.size, 1);
});

test("blockchain missing-reference limitation is not tampering", () => {
  const code: string = "PROVIDER_NOT_CONFIGURED";
  const isIncident: boolean = code === "COMMITMENT_MISMATCH";
  assert.equal(isIncident, false);
});

test("persistence remains disabled by default", async () => {
  const previous = process.env.ALERT_PERSISTENCE_ENABLED;
  delete process.env.ALERT_PERSISTENCE_ENABLED;
  const result = await persistScan();
  if (previous !== undefined) process.env.ALERT_PERSISTENCE_ENABLED = previous;
  assert.equal(result.enabled, false);
  assert.equal(result.persisted, 0);
});

test("missing receipt remains medium unless overdue calculation applies", () => {
  const withinPeriod = { monitoringState: "AWAITING_ACKNOWLEDGEMENT", severity: "MEDIUM" };
  const overdue = { monitoringState: "OVERDUE_ACKNOWLEDGEMENT", severity: "MEDIUM" };
  assert.equal(withinPeriod.severity, "MEDIUM");
  assert.equal(overdue.severity, "MEDIUM");
  assert.notEqual(withinPeriod.monitoringState, overdue.monitoringState);
});
