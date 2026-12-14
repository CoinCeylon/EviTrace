import { prisma } from "../config/database.js";
import { publicKeyFingerprint, verifyEventSignature } from "./signature-verifier.js";

export async function listInstitutionKeys(filters: {
  institutionId?: string;
  algorithm?: "ED25519" | "HMAC_SHA256" | "UNSPECIFIED";
  status?: "ACTIVE" | "EXPIRED" | "REVOKED" | "SUPERSEDED";
}) {
  const keys = await prisma.institutionKey.findMany({
    where: {
      ...(filters.institutionId ? { institutionId: filters.institutionId } : {}),
      ...(filters.algorithm ? { algorithm: filters.algorithm } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    },
    select: {
      id: true,
      institutionId: true,
      institution: { select: { name: true } },
      publicKey: true,
      algorithm: true,
      keyVersion: true,
      validFrom: true,
      validUntil: true,
      status: true,
      registeredAt: true,
      isDemo: true,
    },
    orderBy: [{ institutionId: "asc" }, { keyVersion: "desc" }],
  });

  return {
    data: keys.map((key) => ({
      keyId: key.id,
      institutionId: key.institutionId,
      institutionName: key.institution.name,
      algorithm: key.algorithm,
      keyVersion: key.keyVersion,
      fingerprint: publicKeyFingerprint(key.publicKey),
      fingerprintRepresentation: "SHA-256 over DER SubjectPublicKeyInfo encoding",
      registeredAt: key.registeredAt.toISOString(),
      validFrom: key.validFrom.toISOString(),
      validUntil: key.validUntil?.toISOString() ?? null,
      storedStatus: key.status,
      isDemo: key.isDemo,
      institutionalIdentityTrust: "UNVERIFIED_EXTERNAL_IDENTITY",
    })),
    limitations: [
      "Public-key metadata is stored Oversight data, not established institutional identity.",
      "Historical revocation timing is unavailable when only a current status is stored.",
    ],
  };
}

async function eventVerification(eventId: string) {
  const event = await prisma.eventIndex.findUnique({
    where: { eventId },
    select: {
      eventId: true,
      evidenceId: true,
      institutionId: true,
      eventType: true,
      timestamp: true,
      sequenceNumber: true,
      previousEventHash: true,
      currentEventHash: true,
      canonicalPayload: true,
      signingKeyId: true,
      digitalSignature: true,
      signatureAlgorithm: true,
      signingKey: {
        select: {
          id: true,
          institutionId: true,
          publicKey: true,
          algorithm: true,
          validFrom: true,
          validUntil: true,
          status: true,
        },
      },
    },
  });
  if (!event) return null;

  const result = verifyEventSignature({
    eventId: event.eventId,
    evidenceId: event.evidenceId,
    institutionId: event.institutionId,
    eventType: event.eventType,
    timestamp: event.timestamp,
    sequenceNumber: event.sequenceNumber,
    previousEventHash: event.previousEventHash,
    currentEventHash: event.currentEventHash,
    canonicalPayload: event.canonicalPayload,
    signingKeyId: event.signingKeyId,
    digitalSignature: event.digitalSignature,
    key: event.signingKey,
  });

  return {
    eventId: event.eventId,
    evidenceId: event.evidenceId,
    institutionId: event.institutionId,
    eventType: event.eventType,
    timestamp: event.timestamp.toISOString(),
    signatureAlgorithm: event.signatureAlgorithm,
    signingKeyId: event.signingKeyId,
    keyFingerprint: result.keyFingerprint,
    recordedHash: event.currentEventHash,
    calculatedHash: result.calculatedHash,
    hashIntegrity: result.hashIntegrity,
    cryptographicSignatureResult: result.signatureState,
    cryptographicResult: result.cryptographicResult,
    keyAssociation: result.keyAssociation,
    keyValidity: result.keyValidity,
    institutionalTrust: result.institutionalTrust,
    overallEventAssessment:
      result.signatureState === "VALID" &&
      result.hashIntegrity === "VALID" &&
      result.keyAssociation === "VALID"
        ? "LOCALLY_SIGNATURE_VALID"
        : "NOT_FULLY_VERIFIED",
    findings: result.findings,
    limitations: result.limitations,
  };
}

export async function verifyEvent(eventId: string) {
  return eventVerification(eventId);
}

export async function verifyEvidence(evidenceId: string) {
  const evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId },
    select: { evidenceId: true, caseId: true, isDemo: true, provenance: true },
  });
  if (!evidence) return null;

  const events = await prisma.eventIndex.findMany({
    where: { evidenceId },
    select: {
      eventId: true,
      signingKey: {
        select: {
          id: true,
          institutionId: true,
          algorithm: true,
          keyVersion: true,
          validFrom: true,
          validUntil: true,
          status: true,
          isDemo: true,
        },
      },
    },
    orderBy: [{ timestamp: "asc" }, { sequenceNumber: "asc" }, { eventId: "asc" }],
  });
  const results = await Promise.all(events.map((event) => eventVerification(event.eventId)));

  const valid = results.filter((result) => result?.cryptographicSignatureResult === "VALID").length;
  const invalid = results.filter((result) =>
    result?.cryptographicSignatureResult === "INVALID",
  ).length;
  const missing = results.filter((result) =>
    result?.cryptographicSignatureResult === "MISSING_SIGNATURE",
  ).length;
  const unknownKey = results.filter((result) =>
    result?.cryptographicSignatureResult === "UNKNOWN_KEY",
  ).length;
  const unavailable = results.filter((result) =>
    result &&
    !["VALID", "INVALID", "MISSING_SIGNATURE", "UNKNOWN_KEY"].includes(result.cryptographicSignatureResult),
  ).length;

  const findings = results.flatMap((result) =>
    (result?.findings ?? []).map((finding) => ({
      eventId: result?.eventId,
      code: finding.code,
      description: finding.description,
    })),
  );

  const coverage =
    valid === events.length && events.length > 0
      ? "ALL_EVENTS_LOCALLY_VALID"
      : invalid + unknownKey + missing + unavailable > 0
        ? "PARTIAL_OR_INCOMPLETE"
        : "UNABLE_TO_VERIFY";

  const uniqueKeys = new Map<string, NonNullable<(typeof events)[number]["signingKey"]>>();
  for (const event of events) {
    if (event.signingKey) uniqueKeys.set(event.signingKey.id, event.signingKey);
  }
  const keyMetadata = Array.from(uniqueKeys.values()).map((key) => ({
    keyId: key.id,
    institutionId: key.institutionId,
    algorithm: key.algorithm,
    keyVersion: key.keyVersion,
    validFrom: key.validFrom.toISOString(),
    validUntil: key.validUntil?.toISOString() ?? null,
    storedStatus: key.status,
    isDemo: key.isDemo,
  }));

  return {
    evidenceId,
    caseIdReference: evidence.caseId,
    verificationTimestamp: new Date().toISOString(),
    eventsInspected: events.length,
    validSignatureCount: valid,
    invalidSignatureCount: invalid,
    missingSignatureCount: missing,
    unknownKeyCount: unknownKey,
    unavailableCheckCount: unavailable,
    overallSignatureCoverage: coverage,
    eventResults: results,
    keyMetadata,
    structuredFindings: findings,
    isDemo: evidence.isDemo,
    dataProvenance: evidence.provenance,
    limitations: [
      "A valid signature proves cryptographic possession of a key, not factual event truth or physical custody.",
      "Public-key registry entries are demo or stored metadata, not established real-world institutional identity.",
      "Actor, transfer IDs and receiver fields are outside or incompletely bound by the existing canonical format.",
    ],
  };
}
