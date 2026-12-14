export interface InstitutionListItem {
  institutionId: string;
  institutionName: string;
  institutionType: "POLICE" | "GAD";
  storedConnectivityStatus: "ONLINE" | "OFFLINE" | "UNKNOWN";
  lastSynchronizationTimestamp: string | null;
  isDemo: boolean;
  registeredEvidenceCount: number;
  recordedCustodianEvidenceCount: number;
  custodyEventCount: number;
  incomingTransferCount: number;
  outgoingTransferCount: number;
  openAlertCount: number;
  latestRecordedActivity: string | null;
}

export interface InstitutionDetail {
  institution: Omit<InstitutionListItem, "registeredEvidenceCount" | "recordedCustodianEvidenceCount" | "custodyEventCount" | "incomingTransferCount" | "outgoingTransferCount" | "openAlertCount" | "latestRecordedActivity">;
  evidenceStatistics: {
    registered: number;
    recordedCurrentCustodian: number;
  };
  transferStatistics: {
    incoming: number;
    outgoing: number;
    incomingPending: number;
    outgoingPending: number;
  };
  eventStatistics: {
    recordedCustodyEvents: number;
  };
  publicKeys: Array<{
    keyId: string;
    algorithm: "ED25519" | "HMAC_SHA256" | "UNSPECIFIED";
    version: number;
    validFrom: string;
    validUntil: string | null;
    storedStatus: "ACTIVE" | "EXPIRED" | "REVOKED" | "SUPERSEDED";
    isDemo: boolean;
  }>;
  alertSummary: {
    openCount: number;
    bySeverity: Record<"CRITICAL" | "HIGH" | "MEDIUM" | "LOW", number>;
    byStatus: Record<"DETECTED" | "ASSIGNED" | "UNDER_REVIEW" | "RESOLVED" | "ESCALATED", number>;
  };
  recentActivity: InstitutionActivityItem[];
  dataProvenance: {
    source: "oversight_database";
    isDemo: boolean;
  };
  limitations: {
    storedStatus: string;
    liveApi: string;
    publicKeyVerification: string;
  };
}

export interface InstitutionActivityItem {
  eventId: string;
  eventType: string;
  evidenceId: string;
  timestamp: string;
  sourceInstitutionId: string;
  sourceInstitutionName: string;
  isDemo: boolean;
}

export interface InstitutionActivityResponse {
  institutionId: string;
  data: InstitutionActivityItem[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  isDemo: boolean;
}
