import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { publicKeyFingerprint, verifyEventSignature } from "./signature-verifier.js";

function fixture() {
  const pair = crypto.generateKeyPairSync("ed25519");
  const publicKey = pair.publicKey.export({ type: "spki", format: "pem" }).toString();
  const payload = {
    event_id: "EV-T-E001",
    evidence_id: "EV-T",
    event_type: "EVIDENCE_REGISTRATION",
    institution_id: "POLICE-A",
    source_institution_id: "POLICE-A",
    timestamp: "2026-11-28T08:00:00.000Z",
    sequence_number: 1,
    previous_event_hash: null,
  };
  const canonical = `{${Object.keys(payload).sort().map((key) =>
    `${JSON.stringify(key)}:${JSON.stringify((payload as Record<string, unknown>)[key])}`,
  ).join(",")}}`;
  const hash = crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
  const signature = crypto.sign(null, Buffer.from(hash, "utf8"), pair.privateKey).toString("base64");
  return { pair, publicKey, payload, hash, signature };
}

test("valid Ed25519 signature verifies", () => {
  const f = fixture();
  const result = verifyEventSignature({
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: f.hash,
    canonicalPayload: f.payload,
    signingKeyId: "DEMO-POLICE-A-KEY-001",
    digitalSignature: f.signature,
    key: {
      id: "DEMO-POLICE-A-KEY-001",
      institutionId: "POLICE-A",
      publicKey: f.publicKey,
      algorithm: "ED25519",
      validFrom: new Date("2026-01-01T00:00:00.000Z"),
      validUntil: null,
      status: "ACTIVE",
    },
  });
  assert.equal(result.signatureState, "VALID");
  assert.equal(result.hashIntegrity, "VALID");
});

test("wrong public key invalidates signature", () => {
  const f = fixture();
  const wrong = crypto.generateKeyPairSync("ed25519").publicKey
    .export({ type: "spki", format: "pem" }).toString();
  const result = verifyEventSignature({
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: f.hash,
    canonicalPayload: f.payload,
    signingKeyId: "DEMO-POLICE-A-KEY-001",
    digitalSignature: f.signature,
    key: { id: "DEMO-POLICE-A-KEY-001", institutionId: "POLICE-A", publicKey: wrong, algorithm: "ED25519", validFrom: new Date("2026-01-01T00:00:00.000Z"), validUntil: null, status: "ACTIVE" },
  });
  assert.equal(result.signatureState, "INVALID");
});

test("modified signed message hash mismatch is unavailable rather than valid", () => {
  const f = fixture();
  const modified = { ...f.payload, evidence_id: "EV-MODIFIED" };
  const result = verifyEventSignature({
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: f.hash,
    canonicalPayload: modified,
    signingKeyId: "DEMO-POLICE-A-KEY-001",
    digitalSignature: f.signature,
    key: { id: "DEMO-POLICE-A-KEY-001", institutionId: "POLICE-A", publicKey: f.publicKey, algorithm: "ED25519", validFrom: new Date("2026-01-01T00:00:00.000Z"), validUntil: null, status: "ACTIVE" },
  });
  assert.equal(result.signatureState, "HASH_MISMATCH");
});

test("malformed public key and malformed signature are handled", () => {
  const f = fixture();
  const malformedKey = verifyEventSignature({
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: f.hash,
    canonicalPayload: f.payload,
    signingKeyId: "DEMO-POLICE-A-KEY-001",
    digitalSignature: f.signature,
    key: { id: "DEMO-POLICE-A-KEY-001", institutionId: "POLICE-A", publicKey: "not a key", algorithm: "ED25519", validFrom: new Date("2026-01-01T00:00:00.000Z"), validUntil: null, status: "ACTIVE" },
  });
  assert.equal(malformedKey.signatureState, "MALFORMED_PUBLIC_KEY");

  const malformedSignature = verifyEventSignature({
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: f.hash,
    canonicalPayload: f.payload,
    signingKeyId: "DEMO-POLICE-A-KEY-001",
    digitalSignature: "%%%malformed%%%",
    key: { id: "DEMO-POLICE-A-KEY-001", institutionId: "POLICE-A", publicKey: f.publicKey, algorithm: "ED25519", validFrom: new Date("2026-01-01T00:00:00.000Z"), validUntil: null, status: "ACTIVE" },
  });
  assert.equal(malformedSignature.signatureState, "MALFORMED_SIGNATURE");
});

test("missing and unknown keys remain unavailable", () => {
  const f = fixture();
  const missing = verifyEventSignature({
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: f.hash,
    canonicalPayload: f.payload,
    signingKeyId: null,
    digitalSignature: f.signature,
  });
  assert.equal(missing.signatureState, "UNKNOWN_KEY");
});

test("key institution mismatch and expired key are distinct", () => {
  const f = fixture();
  const mismatch = verifyEventSignature({
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: f.hash,
    canonicalPayload: f.payload,
    signingKeyId: "DEMO-GAD-KEY-001",
    digitalSignature: f.signature,
    key: { id: "DEMO-GAD-KEY-001", institutionId: "GAD", publicKey: f.publicKey, algorithm: "ED25519", validFrom: new Date("2026-01-01T00:00:00.000Z"), validUntil: null, status: "ACTIVE" },
  });
  assert.equal(mismatch.signatureState, "INSTITUTION_KEY_MISMATCH");

  const expired = verifyEventSignature({
    eventId: "EV-T-E001",
    evidenceId: "EV-T",
    institutionId: "POLICE-A",
    eventType: "EVIDENCE_REGISTRATION",
    timestamp: new Date("2026-11-28T08:00:00.000Z"),
    sequenceNumber: 1,
    previousEventHash: null,
    currentEventHash: f.hash,
    canonicalPayload: f.payload,
    signingKeyId: "DEMO-POLICE-A-KEY-001",
    digitalSignature: f.signature,
    key: { id: "DEMO-POLICE-A-KEY-001", institutionId: "POLICE-A", publicKey: f.publicKey, algorithm: "ED25519", validFrom: new Date("2026-01-01T00:00:00.000Z"), validUntil: new Date("2026-01-31T00:00:00.000Z"), status: "ACTIVE" },
  });
  assert.equal(expired.signatureState, "EXPIRED_KEY");
});

test("public-key fingerprint uses standardized DER SPKI encoding", () => {
  const f = fixture();
  assert.match(publicKeyFingerprint(f.publicKey) ?? "", /^[a-f0-9]{64}$/);
});
