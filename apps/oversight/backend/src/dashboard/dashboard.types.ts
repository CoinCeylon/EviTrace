export interface DashboardStatistics {
  institutions: number;
  evidenceItems: number;
  completedTransfers: number;
  pendingTransfers: number;
  ongoingExaminations: number;
  issuedReportEvents: number;
  blockchainVerificationRecords: number;
  signatureVerificationRecords: number;
  openAlerts: number;
  verificationChecks: {
    blockchain: {
      total: number;
      successful: number;
      failed: number;
      unavailable: number;
    };
    signatures: {
      total: number;
      successful: number;
      failed: number;
      unavailable: number;
    };
  };
}

export interface DashboardInstitution {
  institutionId: string;
  institutionName: string;
  institutionType: "POLICE" | "GAD";
  connectivityStatus: "ONLINE" | "OFFLINE" | "UNKNOWN";
  lastSynchronizationTimestamp: string | null;
  latestRecordedActivity: string | null;
  isDemo: boolean;
}

export interface DashboardActivity {
  eventId: string;
  eventType: string;
  evidenceId: string;
  institutionId: string;
  institutionName: string;
  timestamp: string;
  isDemo: boolean;
  sourceReportedStatus: "source-recorded" | "source-recorded-unverified";
}

export interface AlertSummary {
  totalOpen: number;
  noAlertsDetectionNotice: string;
  bySeverity: Record<"CRITICAL" | "HIGH" | "MEDIUM" | "LOW", number>;
  byStatus: Record<"DETECTED" | "ASSIGNED" | "UNDER_REVIEW" | "RESOLVED" | "ESCALATED", number>;
}

export interface DashboardResponse {
  statistics: DashboardStatistics;
  institutions: DashboardInstitution[];
  recentActivity: DashboardActivity[];
  alerts: AlertSummary;
  limitations: {
    institutionalConnectivity: string;
    blockchainConnectivity: string;
    signatureVerification: string;
    alertDetection: string;
  };
  generatedAt: string;
}
