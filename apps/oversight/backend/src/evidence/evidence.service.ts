import { prisma } from "../config/database.js";
import type { EvidenceListItem, EvidenceListResponse, EvidenceTimelineItem } from "./evidence.types.js";

export interface EvidenceListQuery {
  evidenceId?: string;
  caseId?: string;
  search?: string;
  evidenceType?: string;
  registeringInstitution?: string;
  currentCustodian?: string;
  workflowStatus?: string;
  dateFrom?: Date;
  dateTo?: Date;
  page: number;
  pageSize: number;
}

function containsSearch(value: string): { contains: string; mode: "insensitive" } {
  return { contains: value, mode: "insensitive" };
}

export async function listEvidence(query: EvidenceListQuery): Promise<EvidenceListResponse> {
  const where = {
    ...(query.evidenceId ? { evidenceId: containsSearch(query.evidenceId) } : {}),
    ...(query.caseId ? { caseId: containsSearch(query.caseId) } : {}),
    ...(query.evidenceType ? { evidenceType: containsSearch(query.evidenceType) } : {}),
    ...(query.registeringInstitution
      ? { registeringInstitutionId: query.registeringInstitution }
      : {}),
    ...(query.currentCustodian
      ? { currentCustodianId: query.currentCustodian }
      : {}),
    ...(query.workflowStatus
      ? { workflowStatus: query.workflowStatus as never }
      : {}),
    ...(query.dateFrom || query.dateTo
      ? {
          registrationTimestamp: {
            ...(query.dateFrom ? { gte: query.dateFrom } : {}),
            ...(query.dateTo ? { lte: query.dateTo } : {}),
          },
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { evidenceId: containsSearch(query.search) },
            { caseId: containsSearch(query.search) },
            { evidenceType: containsSearch(query.search) },
            { registeringInstitution: { name: containsSearch(query.search) } },
            { currentCustodian: { name: containsSearch(query.search) } },
          ],
        }
      : {}),
  };

  const [totalItems, evidence] = await Promise.all([
    prisma.evidenceIndex.count({ where }),
    prisma.evidenceIndex.findMany({
      where,
      select: {
        evidenceId: true,
        caseId: true,
        evidenceType: true,
        registeringInstitutionId: true,
        registeringInstitution: { select: { name: true } },
        currentCustodianId: true,
        currentCustodian: { select: { name: true } },
        workflowStatus: true,
        registrationTimestamp: true,
        provenance: true,
        isDemo: true,
        events: {
          select: { timestamp: true },
          orderBy: [{ timestamp: "desc" }, { eventId: "desc" }],
          take: 1,
        },
      },
      orderBy: [{ registrationTimestamp: "desc" }, { evidenceId: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);

  const data: EvidenceListItem[] = evidence.map((item) => ({
    evidenceId: item.evidenceId,
    caseId: item.caseId,
    evidenceType: item.evidenceType,
    registeringInstitution: {
      institutionId: item.registeringInstitutionId,
      institutionName: item.registeringInstitution.name,
    },
    recordedCurrentCustodian: item.currentCustodianId && item.currentCustodian
      ? {
          institutionId: item.currentCustodianId,
          institutionName: item.currentCustodian.name,
        }
      : null,
    sourceReportedWorkflowStatus: item.workflowStatus,
    registrationTimestamp: item.registrationTimestamp.toISOString(),
    latestRecordedActivity: item.events[0]?.timestamp.toISOString() ?? null,
    provenance: item.provenance,
    isDemo: item.isDemo,
  }));

  return {
    data,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    },
    isSyntheticDataset: evidence.every((item) => item.isDemo) && evidence.length > 0,
    limitations: {
      liveVerification:
        "Evidence signatures, hashes and blockchain commitments are source-recorded only until independent verification is implemented.",
      custody:
        "Recorded current custodian is not independent proof of physical possession.",
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getEvidenceDetail(evidenceId: string) {
  const evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId },
    select: {
      evidenceId: true,
      caseId: true,
      evidenceType: true,
      registeringInstitutionId: true,
      registeringInstitution: { select: { name: true } },
      currentCustodianId: true,
      currentCustodian: { select: { name: true } },
      workflowStatus: true,
      registrationTimestamp: true,
      latestEventId: true,
      provenance: true,
      isDemo: true,
    },
  });
  if (!evidence) return null;

  const [
    eventCount,
    transferCount,
    relatedAlertCount,
    latestActivity,
    transfers,
    examinationAndReports,
    blockchainRecords,
    signatureRecords,
  ] = await Promise.all([
    prisma.eventIndex.count({ where: { evidenceId } }),
    prisma.transferIndex.count({ where: { evidenceId } }),
    prisma.alert.count({ where: { evidenceId } }),
    prisma.eventIndex.findFirst({
      where: { evidenceId },
      select: { eventId: true, timestamp: true, eventType: true },
      orderBy: [{ timestamp: "desc" }, { eventId: "desc" }],
    }),
    prisma.transferIndex.findMany({
      where: { evidenceId },
      select: {
        transferId: true,
        transferStatus: true,
        sendingInstitutionId: true,
        sendingInstitution: { select: { name: true } },
        receivingInstitutionId: true,
        receivingInstitution: { select: { name: true } },
        initiationTimestamp: true,
        acknowledgementTimestamp: true,
        initiationEventRef: true,
        receiptEventRef: true,
        isDemo: true,
      },
      orderBy: [{ initiationTimestamp: "asc" }, { transferId: "asc" }],
    }),
    prisma.eventIndex.findMany({
      where: {
        evidenceId,
        eventType: { in: ["EXAMINATION_START", "EXAMINATION_COMPLETION", "REPORT_ISSUANCE"] },
      },
      select: { eventId: true, eventType: true, timestamp: true, isDemo: true },
      orderBy: [{ timestamp: "asc" }, { eventId: "asc" }],
    }),
    prisma.blockchainVerification.count({ where: { event: { evidenceId } } }),
    prisma.signatureVerification.count({ where: { event: { evidenceId } } }),
  ]);

  return {
    evidenceId: evidence.evidenceId,
    caseId: evidence.caseId,
    evidenceType: evidence.evidenceType,
    registeringInstitution: {
      institutionId: evidence.registeringInstitutionId,
      institutionName: evidence.registeringInstitution.name,
    },
    recordedCurrentCustodian: evidence.currentCustodianId && evidence.currentCustodian
      ? {
          institutionId: evidence.currentCustodianId,
          institutionName: evidence.currentCustodian.name,
        }
      : null,
    sourceReportedWorkflowStatus: evidence.workflowStatus,
    registrationTimestamp: evidence.registrationTimestamp.toISOString(),
    latestRecordedActivity: latestActivity
      ? {
          eventId: latestActivity.eventId,
          eventType: latestActivity.eventType,
          timestamp: latestActivity.timestamp.toISOString(),
        }
      : null,
    eventCount,
    transferCount,
    relatedAlertCount,
    relatedTransfers: transfers.map((transfer) => ({
      transferId: transfer.transferId,
      transferStatus: transfer.transferStatus,
      sendingInstitution: {
        institutionId: transfer.sendingInstitutionId,
        institutionName: transfer.sendingInstitution.name,
      },
      receivingInstitution: {
        institutionId: transfer.receivingInstitutionId,
        institutionName: transfer.receivingInstitution.name,
      },
      initiationTimestamp: transfer.initiationTimestamp.toISOString(),
      acknowledgementTimestamp: transfer.acknowledgementTimestamp?.toISOString() ?? null,
      initiationEventRef: transfer.initiationEventRef,
      receiptEventRef: transfer.receiptEventRef,
      isDemo: transfer.isDemo,
      receiptRecorded: transfer.receiptEventRef !== null && transfer.acknowledgementTimestamp !== null,
    })),
    examinationAndReportReferences: examinationAndReports.map((event) => ({
      eventId: event.eventId,
      eventType: event.eventType,
      timestamp: event.timestamp.toISOString(),
      isDemo: event.isDemo,
    })),
    verificationSummaries: {
      blockchainRecordCount: blockchainRecords,
      signatureRecordCount: signatureRecords,
      successfulVerificationCount: 0,
      independentVerificationPerformed: false,
    },
    dataProvenance: {
      source: evidence.provenance,
      isDemo: evidence.isDemo,
    },
    verificationLimitations: {
      custody:
        "The source-reported custodian is not independent proof of physical possession.",
      signature:
        "Signature presence is not a signature verification result.",
      hash:
        "Recorded event hashes are source data and have not been independently reconstructed.",
      blockchain:
        "No blockchain transaction is represented as confirmed by this endpoint.",
    },
  };
}

export async function getEvidenceTimeline(evidenceId: string): Promise<{ evidenceId: string; timeline: EvidenceTimelineItem[]; isDemo: boolean; limitations: { custodyValidation: string; sequenceValidation: string } } | null> {
  const evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId },
    select: { evidenceId: true, isDemo: true },
  });
  if (!evidence) return null;

  const [events, transfers] = await Promise.all([
    prisma.eventIndex.findMany({
      where: { evidenceId },
      select: {
        eventId: true,
        eventType: true,
        institutionId: true,
        institution: { select: { name: true } },
        sourceInstitutionId: true,
        sourceInstitution: { select: { name: true } },
        timestamp: true,
        sequenceNumber: true,
        previousEventHash: true,
        currentEventHash: true,
        digitalSignature: true,
        signingKeyId: true,
        cardanoTransactionRef: true,
        isDemo: true,
      },
      orderBy: [{ timestamp: "asc" }, { sequenceNumber: "asc" }, { eventId: "asc" }],
    }),
    prisma.transferIndex.findMany({
      where: { evidenceId },
      select: {
        transferId: true,
        initiationEventRef: true,
        receiptEventRef: true,
      },
    }),
  ]);

  const relatedTransferByEvent = new Map<string, string>();
  for (const transfer of transfers) {
    if (transfer.initiationEventRef) relatedTransferByEvent.set(transfer.initiationEventRef, transfer.transferId);
    if (transfer.receiptEventRef) relatedTransferByEvent.set(transfer.receiptEventRef, transfer.transferId);
  }

  const timeline: EvidenceTimelineItem[] = events.map((event) => ({
    eventId: event.eventId,
    eventType: event.eventType,
    institutionId: event.institutionId,
    institutionName: event.institution.name,
    sourceInstitutionId: event.sourceInstitutionId,
    sourceInstitutionName: event.sourceInstitution.name,
    timestamp: event.timestamp.toISOString(),
    sequenceNumber: event.sequenceNumber,
    relatedTransferReference: relatedTransferByEvent.get(event.eventId) ?? null,
    previousEventHash: event.previousEventHash,
    currentEventHash: event.currentEventHash,
    signatureReferencePresent: event.digitalSignature.length > 0,
    signatureKeyId: event.signingKeyId,
    cardanoTransactionReference: event.cardanoTransactionRef,
    isDemo: event.isDemo,
  }));

  return {
    evidenceId,
    timeline,
    isDemo: evidence.isDemo,
    limitations: {
      custodyValidation: "This timeline shows source-recorded custody context only.",
      sequenceValidation:
        "Chronological display and sequence numbers are not independent custody validation.",
    },
  };
}
