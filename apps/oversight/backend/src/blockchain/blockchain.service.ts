import { prisma } from "../config/database.js";
import { createOversightBlockchainProvider, configuredCardanoNetwork } from "./provider.js";
import { verifyBlockchainEvent } from "./blockchain-verifier.js";

export async function getBlockchainStatus() {
  const provider = createOversightBlockchainProvider();
  return {
    configuredNetwork: configuredCardanoNetwork(),
    providerType: provider.type,
    configurationAvailability: provider.connectivity === "NOT_CONFIGURED"
      ? "NOT_CONFIGURED"
      : "CONFIGURED",
    providerConnectivity: provider.connectivity,
    commitmentProtocolAvailability: "UNAVAILABLE",
    integrationReadiness: "BLOCKED_PENDING_COMMITMENT_PROTOCOL",
    relevantContractContext:
      "The repository contains placeholder Aiken validators and no finalized commitment protocol.",
    limitations: [
      "Provider credentials are server-side and never returned.",
      "No external request is sent until a provider is configured.",
      "Transaction existence is not commitment verification.",
    ],
  };
}

export async function verifyEvidenceBlockchain(evidenceId: string) {
  const evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId },
    select: { evidenceId: true, caseId: true, isDemo: true, provenance: true },
  });
  if (!evidence) return null;
  const events = await prisma.eventIndex.findMany({
    where: { evidenceId },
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
      cardanoTransactionRef: true,
      isDemo: true,
    },
    orderBy: [{ timestamp: "asc" }, { sequenceNumber: "asc" }, { eventId: "asc" }],
  });
  const provider = createOversightBlockchainProvider();
  const results = [];
  for (const event of events) {
    results.push(await verifyBlockchainEvent({
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      eventType: event.eventType,
      timestamp: event.timestamp,
      sequenceNumber: event.sequenceNumber,
      previousEventHash: event.previousEventHash,
      currentEventHash: event.currentEventHash,
      canonicalPayload: event.canonicalPayload,
      cardanoTransactionRef: event.cardanoTransactionRef,
      isDemo: event.isDemo,
    }, provider));
  }

  const verified = results.filter((result) => result.overallAssessment === "VERIFIED").length;
  const mismatches = results.filter((result) =>
    ["COMMITMENT_MISMATCH", "CONTRACT_CONTEXT_MISMATCH", "NETWORK_MISMATCH", "LOCAL_HASH_MISMATCH"].includes(result.overallAssessment),
  ).length;
  const pending = results.filter((result) => result.overallAssessment === "CONFIRMATION_PENDING").length;
  const unavailable = results.length - verified - mismatches - pending;

  return {
    evidenceId,
    caseId: evidence.caseId,
    verificationTimestamp: new Date().toISOString(),
    eventsInspected: events.length,
    eventsWithTransactionReferences: results.filter((result) => result.recordedTransactionReference).length,
    eventsWithoutTransactionReferences: results.filter((result) => !result.recordedTransactionReference).length,
    verifiedCommitmentCount: verified,
    mismatchCount: mismatches,
    pendingCount: pending,
    unavailableCount: unavailable,
    overallCoverage: verified === results.length && results.length > 0
      ? "ALL_EVENTS_VERIFIED"
      : mismatches > 0
        ? "PARTIAL_WITH_MISMATCH"
        : "UNAVAILABLE",
    perEventResults: results,
    dataProvenance: evidence.provenance,
    isDemo: evidence.isDemo,
    limitations: [
      "No live commitment verification is claimed.",
      "No transaction existence is treated as commitment verification.",
      "Placeholder Aiken contracts do not define an EviTrace commitment protocol.",
    ],
  };
}

export async function verifyBlockchainEventById(eventId: string) {
  const event = await prisma.eventIndex.findUnique({
    where: { eventId },
    select: {
      eventId: true,
      evidenceId: true,
      institutionId: true,
      institution: { select: { name: true } },
      eventType: true,
      timestamp: true,
      sequenceNumber: true,
      previousEventHash: true,
      currentEventHash: true,
      canonicalPayload: true,
      cardanoTransactionRef: true,
      isDemo: true,
    },
  });
  if (!event) return null;
  const result = await verifyBlockchainEvent({
    eventId: event.eventId,
    evidenceId: event.evidenceId,
    institutionId: event.institutionId,
    eventType: event.eventType,
    timestamp: event.timestamp,
    sequenceNumber: event.sequenceNumber,
    previousEventHash: event.previousEventHash,
    currentEventHash: event.currentEventHash,
    canonicalPayload: event.canonicalPayload,
    cardanoTransactionRef: event.cardanoTransactionRef,
    isDemo: event.isDemo,
  });
  return {
    ...result,
    institutionName: event.institution.name,
  };
}

export async function listBlockchainTransactions(query: {
  evidenceId?: string;
  institutionId?: string;
  availability?: "PRESENT" | "MISSING";
  page: number;
  pageSize: number;
}) {
  const where = {
    ...(query.evidenceId ? { evidenceId: query.evidenceId } : {}),
    ...(query.institutionId ? { institutionId: query.institutionId } : {}),
    ...(query.availability === "PRESENT" ||
        query.availability === undefined
      ? { cardanoTransactionRef: { not: null } }
      : query.availability === "MISSING"
        ? { cardanoTransactionRef: null }
        : {}),
  };
  const [totalItems, events] = await Promise.all([
    prisma.eventIndex.count({ where }),
    prisma.eventIndex.findMany({
      where,
      select: {
        eventId: true,
        evidenceId: true,
        institutionId: true,
        institution: { select: { name: true } },
        eventType: true,
        timestamp: true,
        cardanoTransactionRef: true,
        isDemo: true,
      },
      orderBy: [{ timestamp: "desc" }, { eventId: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return {
    data: events.map((event) => ({
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      institutionName: event.institution.name,
      eventType: event.eventType,
      timestamp: event.timestamp.toISOString(),
      transactionReference: event.cardanoTransactionRef,
      isDemo: event.isDemo,
    })),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    },
  };
}
