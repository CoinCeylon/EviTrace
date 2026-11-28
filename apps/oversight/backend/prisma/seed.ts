import crypto from "node:crypto";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }

  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalStringify(record[key])}`)
    .join(",")}}`;
}

function hashCanonical(payload: Record<string, unknown>): string {
  return crypto
    .createHash("sha256")
    .update(canonicalStringify(payload), "utf8")
    .digest("hex");
}

function signHash(privateKey: crypto.KeyObject, hash: string): string {
  return crypto.sign(null, Buffer.from(hash, "utf8"), privateKey).toString("base64");
}

interface FixtureEvent {
  eventId: string;
  evidenceId: string;
  eventType:
    | "EVIDENCE_REGISTRATION"
    | "TRANSFER_INITIATION"
    | "RECEIPT_ACKNOWLEDGEMENT"
    | "EXAMINATION_START"
    | "EXAMINATION_COMPLETION"
    | "REPORT_ISSUANCE";
  institutionId: string;
  sourceInstitutionId: string;
  actorRef: string;
  timestamp: string;
  sequence: number;
  tamperSignatureWith?: string;
}

async function main() {
  const existingEv1Terminal = await prisma.eventIndex.findFirst({
    where: {
      eventId: "EV-001-E008",
      evidenceId: "EV-001",
      eventType: "REPORT_ISSUANCE",
      isDemo: true,
    },
  });

  if (existingEv1Terminal) {
    console.log(
      "Complete EV-001 demonstration lifecycle already exists. Existing demo keys, events and verification history were preserved.",
    );
    return;
  }

  const ev1Evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId: "EV-001" },
  });
  if (ev1Evidence) {
    throw new Error(
      "EV-001 already exists but is incomplete. Seed execution stopped to prevent regenerating keys or overwriting partial demo data.",
    );
  }

  const demoInstitutionOrKey = await prisma.institution.findFirst({
    where: { isDemo: true },
  });
  if (demoInstitutionOrKey) {
    throw new Error(
      "A partial demo institution state exists. Seed execution stopped; remove or complete the demo dataset manually.",
    );
  }

  const pairs = {
    "POLICE-A": crypto.generateKeyPairSync("ed25519"),
    "POLICE-B": crypto.generateKeyPairSync("ed25519"),
    GAD: crypto.generateKeyPairSync("ed25519"),
  };

  await prisma.$transaction(async (tx) => {
    for (const institution of [
      { id: "POLICE-A", name: "Police Station A", type: "POLICE" as const },
      { id: "POLICE-B", name: "Police Station B", type: "POLICE" as const },
      { id: "GAD", name: "Government Analyst's Department", type: "GAD" as const },
    ]) {
      const existing = await tx.institution.findUnique({
        where: { id: institution.id },
      });
      if (!existing) {
        await tx.institution.create({
          data: {
            id: institution.id,
            name: institution.name,
            type: institution.type,
            apiUrl: null,
            status: "UNKNOWN",
            isDemo: true,
          },
        });
      } else if (!existing.isDemo) {
        throw new Error(
          `Institution ${institution.id} is a non-demo record. Seed execution preserved it and created no demo replacement.`,
        );
      }

      const keyId = `DEMO-${institution.id}-KEY-001`;
      const existingKey = await tx.institutionKey.findUnique({
        where: { id: keyId },
      });
      if (!existingKey) {
        const publicKey = pairs[institution.id].publicKey.export({
          type: "spki",
          format: "pem",
        }).toString();

        await tx.institutionKey.create({
          data: {
            id: keyId,
            institutionId: institution.id,
            publicKey,
            algorithm: "ED25519",
            keyVersion: 1,
            validFrom: new Date("2026-01-01T00:00:00.000Z"),
            validUntil: null,
            status: "ACTIVE",
            isDemo: true,
          },
        });
      } else if (!existingKey.isDemo) {
        throw new Error(
          `Institution key ${keyId} is a non-demo record. Seed execution preserved it.`,
        );
      }
    }

    await tx.evidenceIndex.create({
      data: {
        evidenceId: "EV-001",
        caseId: "CASE-001",
        evidenceType: "Fictional digital media",
        registeringInstitutionId: "POLICE-A",
        currentCustodianId: "GAD",
        workflowStatus: "REPORTED",
        registrationTimestamp: new Date("2026-11-28T08:00:00.000Z"),
        latestEventId: "EV-001-E008",
        provenance: "Fictional seeded Oversight lifecycle",
        isDemo: true,
      },
    });

    await tx.evidenceIndex.create({
      data: {
        evidenceId: "EV-002",
        caseId: "CASE-DEMO-002",
        evidenceType: "Fictional physical package",
        registeringInstitutionId: "POLICE-A",
        currentCustodianId: "POLICE-B",
        workflowStatus: "AWAITING_RECEIPT",
        registrationTimestamp: new Date("2026-11-28T09:00:00.000Z"),
        latestEventId: "EV-002-E002",
        provenance: "Fictional missing-acknowledgement scenario",
        isDemo: true,
      },
    });

    await tx.evidenceIndex.create({
      data: {
        evidenceId: "EV-003",
        caseId: "CASE-DEMO-003",
        evidenceType: "Fictional tampered media",
        registeringInstitutionId: "POLICE-A",
        currentCustodianId: "POLICE-A",
        workflowStatus: "REGISTERED",
        registrationTimestamp: new Date("2026-11-28T10:00:00.000Z"),
        latestEventId: "EV-003-E002",
        provenance: "Fictional invalid-signature scenario",
        isDemo: true,
      },
    });

    async function seedEvents(events: FixtureEvent[]) {
      let previousHash: string | null = null;

      for (const event of events) {
        const payload: Record<string, unknown> = {
          event_id: event.eventId,
          evidence_id: event.evidenceId,
          event_type: event.eventType,
          institution_id: event.institutionId,
          source_institution_id: event.sourceInstitutionId,
          actor_ref: event.actorRef,
          timestamp: event.timestamp,
          sequence_number: event.sequence,
          previous_event_hash: previousHash,
        };
        const eventHash = hashCanonical(payload);
        let signature = signHash(
          pairs[event.institutionId as keyof typeof pairs].privateKey,
          eventHash,
        );

        if (event.tamperSignatureWith) {
          const unrelatedHash = hashCanonical({
            evidence_id: event.evidenceId,
            event_type: "TAMPERED_FIXTURE",
            unrelated_value: event.tamperSignatureWith,
          });
          signature = signHash(
            pairs[event.institutionId as keyof typeof pairs].privateKey,
            unrelatedHash,
          );
        }

        await tx.eventIndex.create({
          data: {
            eventId: event.eventId,
            evidenceId: event.evidenceId,
            eventType: event.eventType,
            institutionId: event.institutionId,
            actorRef: event.actorRef,
            timestamp: new Date(event.timestamp),
            sequenceNumber: event.sequence,
            previousEventHash: previousHash,
            currentEventHash: eventHash,
            digitalSignature: signature,
            signatureAlgorithm: "ED25519",
            signingKeyId: `DEMO-${event.institutionId}-KEY-001`,
            canonicalPayload: payload,
            cardanoTransactionRef: null,
            sourceInstitutionId: event.sourceInstitutionId,
            isDemo: true,
          },
        });
        previousHash = eventHash;
      }
    }

    await seedEvents([
      { eventId: "EV-001-E001", evidenceId: "EV-001", eventType: "EVIDENCE_REGISTRATION", institutionId: "POLICE-A", sourceInstitutionId: "POLICE-A", actorRef: "DEMO-OFFICER-A-01", timestamp: "2026-11-28T08:00:00.000Z", sequence: 1 },
      { eventId: "EV-001-E002", evidenceId: "EV-001", eventType: "TRANSFER_INITIATION", institutionId: "POLICE-A", sourceInstitutionId: "POLICE-A", actorRef: "DEMO-OFFICER-A-01", timestamp: "2026-11-28T08:15:00.000Z", sequence: 2 },
      { eventId: "EV-001-E003", evidenceId: "EV-001", eventType: "RECEIPT_ACKNOWLEDGEMENT", institutionId: "POLICE-B", sourceInstitutionId: "POLICE-B", actorRef: "DEMO-OFFICER-B-01", timestamp: "2026-11-28T08:30:00.000Z", sequence: 3 },
      { eventId: "EV-001-E004", evidenceId: "EV-001", eventType: "TRANSFER_INITIATION", institutionId: "POLICE-B", sourceInstitutionId: "POLICE-B", actorRef: "DEMO-OFFICER-B-01", timestamp: "2026-11-28T08:45:00.000Z", sequence: 4 },
      { eventId: "EV-001-E005", evidenceId: "EV-001", eventType: "RECEIPT_ACKNOWLEDGEMENT", institutionId: "GAD", sourceInstitutionId: "GAD", actorRef: "DEMO-ANALYST-GAD-01", timestamp: "2026-11-28T09:00:00.000Z", sequence: 5 },
      { eventId: "EV-001-E006", evidenceId: "EV-001", eventType: "EXAMINATION_START", institutionId: "GAD", sourceInstitutionId: "GAD", actorRef: "DEMO-ANALYST-GAD-01", timestamp: "2026-11-28T09:15:00.000Z", sequence: 6 },
      { eventId: "EV-001-E007", evidenceId: "EV-001", eventType: "EXAMINATION_COMPLETION", institutionId: "GAD", sourceInstitutionId: "GAD", actorRef: "DEMO-ANALYST-GAD-01", timestamp: "2026-11-28T10:00:00.000Z", sequence: 7 },
      { eventId: "EV-001-E008", evidenceId: "EV-001", eventType: "REPORT_ISSUANCE", institutionId: "GAD", sourceInstitutionId: "GAD", actorRef: "DEMO-ANALYST-GAD-01", timestamp: "2026-11-28T10:30:00.000Z", sequence: 8 },
    ]);

    await seedEvents([
      { eventId: "EV-002-E001", evidenceId: "EV-002", eventType: "EVIDENCE_REGISTRATION", institutionId: "POLICE-A", sourceInstitutionId: "POLICE-A", actorRef: "DEMO-OFFICER-A-02", timestamp: "2026-11-28T09:00:00.000Z", sequence: 1 },
      { eventId: "EV-002-E002", evidenceId: "EV-002", eventType: "TRANSFER_INITIATION", institutionId: "POLICE-A", sourceInstitutionId: "POLICE-A", actorRef: "DEMO-OFFICER-A-02", timestamp: "2026-11-28T09:15:00.000Z", sequence: 2 },
    ]);

    await seedEvents([
      { eventId: "EV-003-E001", evidenceId: "EV-003", eventType: "EVIDENCE_REGISTRATION", institutionId: "POLICE-A", sourceInstitutionId: "POLICE-A", actorRef: "DEMO-OFFICER-A-03", timestamp: "2026-11-28T10:00:00.000Z", sequence: 1 },
      { eventId: "EV-003-E002", evidenceId: "EV-003", eventType: "TRANSFER_INITIATION", institutionId: "POLICE-A", sourceInstitutionId: "POLICE-A", actorRef: "DEMO-OFFICER-A-03", timestamp: "2026-11-28T10:10:00.000Z", sequence: 2, tamperSignatureWith: "fictional-invalid-signature-fixture" },
    ]);

    await tx.transferIndex.createMany({
      data: [
        { transferId: "TR-001-A-B", evidenceId: "EV-001", sendingInstitutionId: "POLICE-A", receivingInstitutionId: "POLICE-B", initiationTimestamp: new Date("2026-11-28T08:15:00.000Z"), acknowledgementTimestamp: new Date("2026-11-28T08:30:00.000Z"), transferStatus: "ACCEPTED", initiationEventRef: "EV-001-E002", receiptEventRef: "EV-001-E003", sourceReferences: { fixture: "fictional EV-001 Police A to Police B transfer" }, isDemo: true },
        { transferId: "TR-001-B-GAD", evidenceId: "EV-001", sendingInstitutionId: "POLICE-B", receivingInstitutionId: "GAD", initiationTimestamp: new Date("2026-11-28T08:45:00.000Z"), acknowledgementTimestamp: new Date("2026-11-28T09:00:00.000Z"), transferStatus: "ACCEPTED", initiationEventRef: "EV-001-E004", receiptEventRef: "EV-001-E005", sourceReferences: { fixture: "fictional EV-001 Police B to GAD transfer" }, isDemo: true },
        { transferId: "TR-002-A-B", evidenceId: "EV-002", sendingInstitutionId: "POLICE-A", receivingInstitutionId: "POLICE-B", initiationTimestamp: new Date("2026-11-28T09:15:00.000Z"), acknowledgementTimestamp: null, transferStatus: "AWAITING_RECEIPT", initiationEventRef: "EV-002-E002", receiptEventRef: null, sourceReferences: { fixture: "fictional missing-acknowledgement transfer" }, isDemo: true },
        { transferId: "TR-003-A-B", evidenceId: "EV-003", sendingInstitutionId: "POLICE-A", receivingInstitutionId: "POLICE-B", initiationTimestamp: new Date("2026-11-28T10:10:00.000Z"), acknowledgementTimestamp: null, transferStatus: "INITIATED", initiationEventRef: "EV-003-E002", receiptEventRef: null, sourceReferences: { fixture: "fictional invalid-signature transfer" }, isDemo: true },
      ],
    });
  });

  console.log("EviTrace Oversight demonstration seed completed atomically.");
  console.log("No private keys or blockchain confirmations were persisted.");
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown seed failure";
    console.error(message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
