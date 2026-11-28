import { sha256Canonical } from "./canonical.js";

export interface IndexedEventForHash {
  eventId: string;
  evidenceId: string;
  eventType: string;
  institutionId: string;
  sourceInstitutionId: string;
  actorRef: string | null;
  timestamp: Date;
  sequenceNumber: number;
  previousEventHash: string | null;
  currentEventHash: string;
  canonicalPayload: unknown;
  signingKeyId: string | null;
  digitalSignature: string;
  cardanoTransactionRef: string | null;
}

export interface EventHashResult {
  eventId: string;
  result: "VALID" | "MISMATCH" | "MISSING_HASH" | "INVALID_FORMAT" | "INCONSISTENT_PAYLOAD" | "MISSING_FIELDS";
  calculatedHash: string | null;
  recordedHash: string | null;
  explanation: string;
}

export function verifyEventHash(event: IndexedEventForHash): EventHashResult {
  if (!event.currentEventHash || event.currentEventHash.trim() === "") {
    return {
      eventId: event.eventId,
      result: "MISSING_HASH",
      calculatedHash: null,
      recordedHash: null,
      explanation: "The indexed event has no current event hash.",
    };
  }
  if (!/^[a-f0-9]{64}$/i.test(event.currentEventHash)) {
    return {
      eventId: event.eventId,
      result: "INVALID_FORMAT",
      calculatedHash: null,
      recordedHash: event.currentEventHash,
      explanation: "The recorded hash is not a lowercase/hex 64-character SHA-256 digest.",
    };
  }

  if (!event.canonicalPayload || typeof event.canonicalPayload !== "object" || Array.isArray(event.canonicalPayload)) {
    return {
      eventId: event.eventId,
      result: "MISSING_FIELDS",
      calculatedHash: null,
      recordedHash: event.currentEventHash,
      explanation: "The canonical payload is missing or is not an object.",
    };
  }

  const payload = event.canonicalPayload as Record<string, unknown>;
  const required = [
    "event_id",
    "evidence_id",
    "event_type",
    "institution_id",
    "source_institution_id",
    "timestamp",
    "sequence_number",
    "previous_event_hash",
  ];
  if (required.some((key) => !(key in payload))) {
    return {
      eventId: event.eventId,
      result: "MISSING_FIELDS",
      calculatedHash: null,
      recordedHash: event.currentEventHash,
      explanation: "Required canonical payload fields are missing.",
    };
  }

  const indexedMatches =
    payload.event_id === event.eventId &&
    payload.evidence_id === event.evidenceId &&
    payload.event_type === event.eventType &&
    payload.institution_id === event.institutionId &&
    payload.source_institution_id === event.sourceInstitutionId &&
    payload.timestamp === event.timestamp.toISOString() &&
    payload.sequence_number === event.sequenceNumber &&
    payload.previous_event_hash === event.previousEventHash;

  if (!indexedMatches) {
    return {
      eventId: event.eventId,
      result: "INCONSISTENT_PAYLOAD",
      calculatedHash: null,
      recordedHash: event.currentEventHash,
      explanation: "Canonical payload fields do not correspond to integrity-sensitive indexed event fields.",
    };
  }

  const calculatedHash = sha256Canonical(payload);
  if (calculatedHash !== event.currentEventHash.toLowerCase()) {
    return {
      eventId: event.eventId,
      result: "MISMATCH",
      calculatedHash,
      recordedHash: event.currentEventHash,
      explanation: "The independently reconstructed SHA-256 digest differs from the recorded current event hash.",
    };
  }

  return {
    eventId: event.eventId,
    result: "VALID",
    calculatedHash,
    recordedHash: event.currentEventHash,
    explanation: "Canonical payload and indexed integrity-sensitive fields are consistent and the SHA-256 digest matches.",
  };
}
