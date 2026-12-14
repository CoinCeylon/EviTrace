import crypto from "node:crypto";
import { sha256Canonical } from "../custody-audit/canonical.js";

export type SignatureResult =
  | "VALID"
  | "INVALID"
  | "UNKNOWN_KEY"
  | "MISSING_SIGNATURE"
  | "UNSUPPORTED_ALGORITHM"
  | "MALFORMED_PUBLIC_KEY"
  | "MALFORMED_SIGNATURE"
  | "EXPIRED_KEY"
  | "REVOKED_KEY"
  | "KEY_NOT_YET_VALID"
  | "INSTITUTION_KEY_MISMATCH"
  | "HASH_MISMATCH"
  | "UNABLE_TO_VERIFY";

export interface SignatureVerificationInput {
  eventId: string;
  evidenceId: string;
  institutionId: string;
  eventType: string;
  timestamp: Date;
  sequenceNumber: number;
  previousEventHash: string | null;
  currentEventHash: string;
  canonicalPayload: unknown;
  signingKeyId: string | null;
  digitalSignature: string;
  key?: {
    id: string;
    institutionId: string;
    publicKey: string;
    algorithm: string;
    validFrom: Date;
    validUntil: Date | null;
    status: string;
  } | null;
}

export interface SignatureVerificationResult {
  eventId: string;
  cryptographicResult: "VALID" | "INVALID" | "UNABLE_TO_VERIFY";
  signatureState: SignatureResult;
  hashIntegrity: "VALID" | "MISMATCH" | "MISSING" | "INVALID_FORMAT";
  keyAssociation: "VALID" | "UNKNOWN_KEY" | "MISMATCH";
  keyValidity: "VALID" | "EXPIRED" | "REVOKED" | "NOT_YET_VALID" | "UNCERTAIN" | "UNAVAILABLE";
  institutionalTrust:
    | "DEMO_ONLY"
    | "UNVERIFIED_EXTERNAL_IDENTITY"
    | "UNKNOWN";
  calculatedHash: string | null;
  keyFingerprint: string | null;
  findings: Array<{
    code: string;
    description: string;
  }>;
  limitations: string[];
}

export function publicKeyFingerprint(publicKeyPem: string): string | null {
  try {
    const key = crypto.createPublicKey(publicKeyPem);
    const der = key.export({ type: "spki", format: "der" });
    return crypto.createHash("sha256").update(der).digest("hex");
  } catch {
    return null;
  }
}

function malformedSignature(signature: string): boolean {
  if (!signature || signature.trim() === "") return true;
  if (!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(signature)) return true;
  try {
    return Buffer.from(signature, "base64").length !== 64;
  } catch {
    return true;
  }
}

export function verifyEventSignature(input: SignatureVerificationInput): SignatureVerificationResult {
  const findings: Array<{ code: string; description: string }> = [];
  const limitations = [
    "A valid mathematical signature does not prove the factual truth of the event or physical custody.",
    "Demo public keys establish a cryptographic fixture, not real-world institutional identity.",
  ];

  let calculatedHash: string | null = null;
  let hashIntegrity: "VALID" | "MISMATCH" | "MISSING" | "INVALID_FORMAT" = "VALID";

  if (!input.currentEventHash || !/^[a-f0-9]{64}$/i.test(input.currentEventHash)) {
    hashIntegrity = input.currentEventHash ? "INVALID_FORMAT" : "MISSING";
  }

  if (input.canonicalPayload && typeof input.canonicalPayload === "object" &&
      !Array.isArray(input.canonicalPayload)) {
    const payload = input.canonicalPayload as Record<string, unknown>;
    const indexedMatches =
      payload.event_id === input.eventId &&
      payload.evidence_id === input.evidenceId &&
      payload.event_type === input.eventType &&
      payload.institution_id === input.institutionId &&
      payload.source_institution_id === input.institutionId &&
      payload.timestamp === input.timestamp.toISOString() &&
      payload.sequence_number === input.sequenceNumber &&
      payload.previous_event_hash === input.previousEventHash;

    if (indexedMatches) {
      calculatedHash = sha256Canonical(payload);
      if (hashIntegrity === "VALID" &&
          calculatedHash !== input.currentEventHash.toLowerCase()) {
        hashIntegrity = "MISMATCH";
      }
    } else {
      calculatedHash = null;
      hashIntegrity = "MISMATCH";
    }
  } else {
    calculatedHash = null;
    hashIntegrity = "MISSING";
  }

  if (!input.signingKeyId) {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "UNKNOWN_KEY",
      hashIntegrity,
      keyAssociation: "UNKNOWN_KEY",
      keyValidity: "UNAVAILABLE",
      institutionalTrust: "UNKNOWN",
      calculatedHash,
      keyFingerprint: null,
      findings: [{ code: "UNKNOWN_SIGNING_KEY", description: "The event has no signing-key reference." }],
      limitations,
    };
  }
  if (!input.key) {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "UNKNOWN_KEY",
      hashIntegrity,
      keyAssociation: "UNKNOWN_KEY",
      keyValidity: "UNAVAILABLE",
      institutionalTrust: "UNKNOWN",
      calculatedHash,
      keyFingerprint: null,
      findings: [{ code: "UNKNOWN_SIGNING_KEY", description: "The referenced signing key was not found." }],
      limitations,
    };
  }

  const fingerprint = publicKeyFingerprint(input.key.publicKey);
  const keyAlgorithmSupported = input.key.algorithm === "ED25519";
  if (!keyAlgorithmSupported) {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "UNSUPPORTED_ALGORITHM",
      hashIntegrity,
      keyAssociation: "VALID",
      keyValidity: "UNCERTAIN",
      institutionalTrust: "DEMO_ONLY",
      calculatedHash,
      keyFingerprint: fingerprint,
      findings: [{ code: "UNSUPPORTED_KEY_ALGORITHM", description: "The referenced key is not an Ed25519 key." }],
      limitations,
    };
  }
  if (!fingerprint) {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "MALFORMED_PUBLIC_KEY",
      hashIntegrity,
      keyAssociation: "VALID",
      keyValidity: "UNCERTAIN",
      institutionalTrust: "DEMO_ONLY",
      calculatedHash,
      keyFingerprint: null,
      findings: [{ code: "MALFORMED_PUBLIC_KEY", description: "The public key cannot be parsed as a cryptographic key." }],
      limitations,
    };
  }
  if (input.key.institutionId !== input.institutionId) {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "INSTITUTION_KEY_MISMATCH",
      hashIntegrity,
      keyAssociation: "MISMATCH",
      keyValidity: "UNCERTAIN",
      institutionalTrust: "DEMO_ONLY",
      calculatedHash,
      keyFingerprint: fingerprint,
      findings: [{ code: "INSTITUTION_KEY_MISMATCH", description: "The signing key belongs to a different institution." }],
      limitations,
    };
  }

  let keyValidity: "VALID" | "EXPIRED" | "REVOKED" | "NOT_YET_VALID" | "UNCERTAIN" = "VALID";
  let signatureState: SignatureResult = "VALID";
  if (input.timestamp < input.key.validFrom) {
    keyValidity = "NOT_YET_VALID";
    signatureState = "KEY_NOT_YET_VALID";
  } else if (input.key.validUntil && input.timestamp > input.key.validUntil) {
    keyValidity = "EXPIRED";
    signatureState = "EXPIRED_KEY";
  } else if (input.key.status === "REVOKED") {
    keyValidity = "UNCERTAIN";
    signatureState = "REVOKED_KEY";
  } else if (input.key.status === "EXPIRED") {
    keyValidity = "EXPIRED";
    signatureState = "EXPIRED_KEY";
  } else if (input.key.status === "SUPERSEDED") {
    keyValidity = "UNCERTAIN";
  }

  if (!input.digitalSignature) {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "MISSING_SIGNATURE",
      hashIntegrity,
      keyAssociation: "VALID",
      keyValidity,
      institutionalTrust: "DEMO_ONLY",
      calculatedHash,
      keyFingerprint: fingerprint,
      findings: [{ code: "MISSING_SIGNATURE", description: "The event has no stored signature." }],
      limitations,
    };
  }
  if (malformedSignature(input.digitalSignature)) {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "MALFORMED_SIGNATURE",
      hashIntegrity,
      keyAssociation: "VALID",
      keyValidity,
      institutionalTrust: "DEMO_ONLY",
      calculatedHash,
      keyFingerprint: fingerprint,
      findings: [{ code: "MALFORMED_SIGNATURE", description: "The stored signature is not valid base64 Ed25519 signature data." }],
      limitations,
    };
  }
  if (hashIntegrity !== "VALID" || !calculatedHash) {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "HASH_MISMATCH",
      hashIntegrity,
      keyAssociation: "VALID",
      keyValidity,
      institutionalTrust: "DEMO_ONLY",
      calculatedHash,
      keyFingerprint: fingerprint,
      findings: [{ code: "HASH_MISMATCH", description: "The event signature must not be validated against an inconsistent reconstructed hash." }],
      limitations,
    };
  }

  try {
    const publicKey = crypto.createPublicKey(input.key.publicKey);
    const asn1Type = publicKey.asymmetricKeyType;
    if (asn1Type !== "ed25519") {
      return {
        eventId: input.eventId,
        cryptographicResult: "UNABLE_TO_VERIFY",
        signatureState: "UNSUPPORTED_ALGORITHM",
        hashIntegrity,
        keyAssociation: "VALID",
        keyValidity,
        institutionalTrust: "DEMO_ONLY",
        calculatedHash,
        keyFingerprint: fingerprint,
        findings: [{ code: "PUBLIC_KEY_NOT_ED25519", description: "The parsed public key is not an Ed25519 key." }],
        limitations,
      };
    }
    const signatureBytes = Buffer.from(input.digitalSignature, "base64");
    const valid = crypto.verify(
      null,
      Buffer.from(calculatedHash, "utf8"),
      publicKey,
      signatureBytes,
    );
    if (!valid) {
      return {
        eventId: input.eventId,
        cryptographicResult: "INVALID",
        signatureState: "INVALID",
        hashIntegrity,
        keyAssociation: "VALID",
        keyValidity,
        institutionalTrust: "DEMO_ONLY",
        calculatedHash,
        keyFingerprint: fingerprint,
        findings: [{ code: "ED25519_SIGNATURE_INVALID", description: "The Ed25519 signature does not validate against the reconstructed hexadecimal SHA-256 digest bytes." }],
        limitations,
      };
    }
  } catch {
    return {
      eventId: input.eventId,
      cryptographicResult: "UNABLE_TO_VERIFY",
      signatureState: "UNABLE_TO_VERIFY",
      hashIntegrity,
      keyAssociation: "VALID",
      keyValidity,
      institutionalTrust: "DEMO_ONLY",
      calculatedHash,
      keyFingerprint: fingerprint,
      findings: [{ code: "SIGNATURE_VERIFICATION_ERROR", description: "Cryptographic verification could not be completed." }],
      limitations,
    };
  }

  if (signatureState !== "VALID") {
    return {
      eventId: input.eventId,
      cryptographicResult: "INVALID",
      signatureState,
      hashIntegrity,
      keyAssociation: "VALID",
      keyValidity,
      institutionalTrust: "DEMO_ONLY",
      calculatedHash,
      keyFingerprint: fingerprint,
      findings: [{ code: signatureState, description: `Key validity prevented accepting the signature as valid: ${signatureState}.` }],
      limitations,
    };
  }

  return {
    eventId: input.eventId,
    cryptographicResult: "VALID",
    signatureState: "VALID",
    hashIntegrity,
    keyAssociation: "VALID",
    keyValidity: "VALID",
    institutionalTrust: "DEMO_ONLY",
    calculatedHash,
    keyFingerprint: fingerprint,
    findings: [{ code: "ED25519_SIGNATURE_VALID", description: "The signature verifies mathematically against the reconstructed SHA-256 digest." }],
    limitations,
  };
}
