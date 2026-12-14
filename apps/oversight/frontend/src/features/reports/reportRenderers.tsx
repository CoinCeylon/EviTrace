import {
  HumanTimestamp,
  ReportMetadata,
  ReportMetric,
  ReportSection,
  ReportTable,
  StatusBadge,
  humanize,
} from './reportComponents'

type Envelope = {
  metadata: Record<string, any>
  reportData: Record<string, any>
}

function text(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Not recorded'
  if (typeof value === 'string') return humanize(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return 'Not recorded'
}

function assessmentTone(value: unknown): 'neutral' | 'success' | 'warning' | 'danger' {
  const label = String(value ?? '').toUpperCase()
  if (label === 'CONSISTENT' || label === 'VALID' || label === 'VERIFIED' || label === 'RESOLVED') return 'success'
  if (label === 'INCOMPLETE' || label === 'PENDING' || label === 'UNAVAILABLE' || label === 'UNDER_REVIEW') return 'warning'
  if (label === 'INCONSISTENT' || label === 'INVALID' || label === 'MISMATCH' || label === 'CRITICAL' || label === 'HIGH') return 'danger'
  return 'neutral'
}

function CommonHeader({ envelope }: { envelope: Envelope }) {
  const metadata = envelope.metadata
  return (
    <ReportMetadata items={[
      ['Report Reference', metadata.reportReference],
      ['Generated (UTC)', metadata.generatedAtUtc],
      ['Prepared by', `${metadata.generatedBy?.fullName ?? 'Unknown'} · ${humanize(metadata.generatedBy?.role)}`],
      ['Subject', metadata.subjectIdentifier],
      ['Reporting period', metadata.applicableDateRange?.dateFrom || metadata.applicableDateRange?.dateTo
        ? `${metadata.applicableDateRange.dateFrom ? new Date(metadata.applicableDateRange.dateFrom).toUTCString() : 'Beginning'} — ${metadata.applicableDateRange.dateTo ? new Date(metadata.applicableDateRange.dateTo).toUTCString() : 'Present'}`
        : 'No bounded reporting period'],
    ]} />
  )
}

export function EvidenceReport({ envelope }: { envelope: Envelope }) {
  const data = envelope.reportData
  const evidence = data.evidence ?? {}
  const custody = data.custody
  const signature = data.signatureVerification
  const blockchain = data.blockchainVerification
  const transfers = Array.isArray(data.transfers) ? data.transfers : []
  const alerts = Array.isArray(data.persistedAlerts) ? data.persistedAlerts : []

  return (
    <>
      <CommonHeader envelope={envelope} />
      <ReportSection title="Executive Summary">
        <p className="text-xs leading-6 text-slate-700">
          Evidence {text(evidence.evidenceId)} is recorded under case {text(evidence.caseId)}.
          {' '}The local custody assessment is <strong>{text(custody?.overallClassification)}</strong>.
          Signature coverage is <strong>{text(signature?.overallSignatureCoverage)}</strong>;
          blockchain coverage is <strong>{text(blockchain?.overallCoverage)}</strong>.
        </p>
      </ReportSection>
      <ReportSection title="Key Metrics">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <ReportMetric label="Events" value={custody?.totalEventsInspected ?? 0} />
          <ReportMetric label="Passed checks" value={custody?.passedChecks ?? 0} />
          <ReportMetric label="Failed checks" value={custody?.failedChecks ?? 0} />
          <ReportMetric label="Unavailable" value={custody?.unavailableChecks ?? 0} />
        </div>
      </ReportSection>
      <ReportSection title="Evidence Identification">
        <ReportTable
          headers={['Field', 'Recorded value']}
          rows={[
            ['Evidence ID', evidence.evidenceId],
            ['Case ID', evidence.caseId],
            ['Evidence type', evidence.evidenceType],
            ['Registering institution', evidence.registeringInstitution?.institutionName],
            ['Recorded current custodian', evidence.currentCustodian?.institutionName],
            ['Source workflow status', humanize(evidence.workflowStatus)],
            ['Registration timestamp', <HumanTimestamp key="reg" value={evidence.registrationTimestamp} />],
          ]}
        />
      </ReportSection>
      <ReportSection title="Verification Summary">
        <ReportTable
          headers={['Dimension', 'Classification', 'Passed', 'Failed', 'Incomplete', 'Unavailable']}
          rows={Object.entries(custody?.dimensions ?? {}).map(([key, dimension]: [string, any]) => [
            humanize(key),
            <StatusBadge key="status" label={humanize(dimension.classification)} tone={assessmentTone(dimension.classification)} />,
            dimension.passedChecks ?? 0,
            dimension.failedChecks ?? 0,
            dimension.incompleteChecks ?? 0,
            dimension.unavailableChecks ?? 0,
          ])}
        />
      </ReportSection>
      <ReportSection title="Chain-of-Custody Timeline">
        <ReportTable
          headers={['Sequence', 'Timestamp', 'Event', 'Institution', 'Hash result', 'Link result']}
          rows={(custody?.timeline ?? []).map((event: any) => [
            event.sequenceNumber,
            <HumanTimestamp key="time" value={event.timestamp} />,
            humanize(event.eventType),
            event.institutionName,
            <StatusBadge key="hash" label={humanize(event.hashResult)} tone={assessmentTone(event.hashResult)} />,
            <StatusBadge key="link" label={humanize(event.previousLinkResult)} tone={assessmentTone(event.previousLinkResult)} />,
          ])}
        />
      </ReportSection>
      <ReportSection title="Digital Signature Verification">
        <ReportTable
          headers={['Signature check', 'Count']}
          rows={[
            ['Valid signatures', signature?.validSignatureCount ?? 0],
            ['Invalid signatures', signature?.invalidSignatureCount ?? 0],
            ['Missing signatures', signature?.missingSignatureCount ?? 0],
            ['Unknown keys', signature?.unknownKeyCount ?? 0],
            ['Unavailable checks', signature?.unavailableCheckCount ?? 0],
          ]}
        />
        {(signature?.structuredFindings ?? []).length > 0 && (
          <div className="mt-3 space-y-2">
            {signature.structuredFindings.map((finding: any) => (
              <p key={`${finding.eventId}-${finding.code}`} className="text-xs leading-5">
                <strong>{finding.eventId ?? 'Event'}:</strong> {finding.description}
              </p>
            ))}
          </div>
        )}
      </ReportSection>
      <ReportSection title="Transfer Assessment">
        <ReportTable
          headers={['Transfer', 'Sender', 'Receiver', 'Status', 'Initiated', 'Acknowledged']}
          rows={transfers.map((transfer: any) => [
            transfer.transferId,
            transfer.sendingInstitutionId,
            transfer.receivingInstitutionId,
            humanize(transfer.transferStatus),
            <HumanTimestamp key="started" value={transfer.initiationTimestamp} />,
            transfer.acknowledgementTimestamp
              ? <HumanTimestamp key="ack" value={transfer.acknowledgementTimestamp} />
              : 'Not recorded',
          ])}
        />
      </ReportSection>
      <ReportSection title="Blockchain Verification">
        <ReportTable
          headers={['Check', 'Result']}
          rows={[
            ['Coverage', text(blockchain?.overallCoverage)],
            ['Transaction references', blockchain?.eventsWithTransactionReferences ?? 0],
            ['Verified commitments', blockchain?.verifiedCommitmentCount ?? 0],
            ['Mismatches', blockchain?.mismatchCount ?? 0],
            ['Unavailable checks', blockchain?.unavailableCount ?? 0],
          ]}
        />
      </ReportSection>
      <ReportSection title="Identified Incidents">
        <ReportTable
          headers={['Alert', 'Category', 'Severity', 'Status', 'Detected']}
          rows={alerts.map((alert: any) => [
            alert.alertId,
            humanize(alert.category),
            <StatusBadge key="severity" label={humanize(alert.severity)} tone={assessmentTone(alert.severity)} />,
            humanize(alert.status),
            <HumanTimestamp key="detected" value={alert.detectionTimestamp} />,
          ])}
        />
      </ReportSection>
      <ReportSection title="Recommended Follow-up Actions">
        <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-slate-700">
          {(custody?.findings ?? []).map((finding: any) => (
            <li key={finding.code}>{finding.description}</li>
          ))}
          {(custody?.findings ?? []).length === 0 && <li>No local follow-up findings were identified.</li>}
        </ul>
      </ReportSection>
    </>
  )
}

export function CustodyReport({ envelope }: { envelope: Envelope }) {
  const data = envelope.reportData
  const evidence = data.evidence ?? {}
  const custody = data.custody
  const transfers = Array.isArray(data.transfers) ? data.transfers : []
  return (
    <>
      <CommonHeader envelope={envelope} />
      <ReportSection title="Executive Summary">
        <p className="text-xs leading-6 text-slate-700">
          This report presents the source-recorded custody assessment for evidence {text(evidence.evidenceId)}.
          {' '}The overall local assessment is <strong>{text(custody?.overallClassification)}</strong>.
          Recorded custody is not independent proof of physical possession.
        </p>
      </ReportSection>
      <ReportSection title="Evidence Identification">
        <ReportMetadata items={[
          ['Evidence ID', evidence.evidenceId],
          ['Recorded registering institution', evidence.registeringInstitutionId],
          ['Recorded current custodian', evidence.currentCustodianId],
          ['Source workflow status', humanize(evidence.workflowStatus)],
        ]} />
      </ReportSection>
      <ReportSection title="Custody and Transfer Timeline">
        <ReportTable
          headers={['Transfer', 'Sender', 'Receiver', 'Initiated', 'Acknowledged', 'Status']}
          rows={transfers.map((transfer: any) => [
            transfer.transferId,
            transfer.sendingInstitutionId,
            transfer.receivingInstitutionId,
            <HumanTimestamp key="init" value={transfer.initiationTimestamp} />,
            transfer.acknowledgementTimestamp
              ? <HumanTimestamp key="ack" value={transfer.acknowledgementTimestamp} />
              : 'Not established',
            humanize(transfer.transferStatus),
          ])}
        />
      </ReportSection>
      <ReportSection title="Chronological Event Timeline">
        <ReportTable
          headers={['Sequence', 'Timestamp', 'Event', 'Institution', 'Hash', 'Hash Chain']}
          rows={(custody?.timeline ?? []).map((event: any) => [
            event.sequenceNumber,
            <HumanTimestamp key="time" value={event.timestamp} />,
            humanize(event.eventType),
            event.institutionName,
            humanize(event.hashResult),
            humanize(event.previousLinkResult),
          ])}
        />
      </ReportSection>
      <ReportSection title="Missing or Inconsistent Records">
        <ReportTable
          headers={['Finding', 'Severity', 'Description']}
          rows={(custody?.findings ?? []).map((finding: any) => [
            finding.code,
            <StatusBadge key="severity" label={finding.severity} tone={assessmentTone(finding.severity)} />,
            finding.description,
          ])}
        />
      </ReportSection>
      <ReportSection title="Assessment">
        <StatusBadge
          label={humanize(custody?.overallClassification)}
          tone={assessmentTone(custody?.overallClassification)}
        />
      </ReportSection>
    </>
  )
}

export function IncidentReport({ envelope }: { envelope: Envelope }) {
  const alert = envelope.reportData.alert ?? {}
  const reviews = Array.isArray(alert.reviews) ? alert.reviews : []
  return (
    <>
      <CommonHeader envelope={envelope} />
      <ReportSection title="Executive Summary">
        <p className="text-xs leading-6 text-slate-700">
          Alert {text(alert.alertId)} is categorized as {text(alert.category)} with
          {' '}<strong>{text(alert.severity)}</strong> severity and is currently {text(alert.status)}.
        </p>
      </ReportSection>
      <ReportSection title="Incident Identification">
        <ReportMetadata items={[
          ['Alert ID', alert.alertId],
          ['Category', humanize(alert.category)],
          ['Severity', humanize(alert.severity)],
          ['Status', humanize(alert.status)],
          ['Detected', <HumanTimestamp key="detected" value={alert.detectionTimestamp} />],
          ['Evidence', alert.evidenceId],
          ['Event', alert.eventId],
          ['Transfer', alert.transferId],
          ['Institution', alert.institution?.name ?? alert.institutionId],
          ['Assigned officer', alert.assignedReviewer?.fullName],
        ]} />
      </ReportSection>
      <ReportSection title="Supporting Findings">
        <p className="text-xs leading-6 text-slate-700">{text(alert.description)}</p>
        {alert.supportingDetails && (
          <ReportMetadata items={[
            ['Expected', alert.supportingDetails.expected],
            ['Observed', alert.supportingDetails.observed],
            ['Explanation', alert.supportingDetails.explanation],
          ]} />
        )}
      </ReportSection>
      <ReportSection title="Review History">
        <ReportTable
          headers={['Timestamp', 'Action', 'Previous', 'New', 'Notes']}
          rows={reviews.map((review: any) => [
            <HumanTimestamp key="time" value={review.timestamp} />,
            humanize(review.action),
            humanize(review.previousStatus),
            humanize(review.newStatus),
            review.notes || 'No note recorded',
          ])}
        />
      </ReportSection>
    </>
  )
}

export function InstitutionReport({ envelope }: { envelope: Envelope }) {
  const data = envelope.reportData
  const institution = data.institution?.institution ?? data.institution
  const evidence = data.institution?.evidenceStatistics
  const transfers = data.institution?.transferStatistics
  const alerts = data.institution?.alertSummary
  const activity = data.activity?.data ?? []
  return (
    <>
      <CommonHeader envelope={envelope} />
      <ReportSection title="Executive Summary">
        <p className="text-xs leading-6 text-slate-700">
          Institution report for {text(institution?.institutionName)} ({text(institution?.institutionId)}).
          This summary uses recorded database values and does not establish live compliance or misconduct.
        </p>
      </ReportSection>
      <ReportSection title="Institution Identification">
        <ReportMetadata items={[
          ['Institution', institution?.institutionName],
          ['Institution ID', institution?.institutionId],
          ['Institution type', institution?.institutionType],
          ['Stored status', humanize(institution?.storedConnectivityStatus)],
          ['Last synchronization', <HumanTimestamp key="sync" value={institution?.lastSynchronizationTimestamp} />],
        ]} />
      </ReportSection>
      <ReportSection title="Activity Summary">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <ReportMetric label="Registered evidence" value={evidence?.registered ?? 0} />
          <ReportMetric label="Incoming transfers" value={transfers?.incoming ?? 0} />
          <ReportMetric label="Outgoing transfers" value={transfers?.outgoing ?? 0} />
          <ReportMetric label="Open alerts" value={alerts?.openCount ?? 0} />
        </div>
      </ReportSection>
      <ReportSection title="Recorded Activity">
        <ReportTable
          headers={['Timestamp', 'Event', 'Evidence', 'Source institution']}
          rows={activity.map((item: any) => [
            <HumanTimestamp key="time" value={item.timestamp} />,
            humanize(item.eventType),
            item.evidenceId,
            item.sourceInstitutionName,
          ])}
        />
      </ReportSection>
    </>
  )
}

export function BlockchainReport({ envelope }: { envelope: Envelope }) {
  const data = envelope.reportData
  const blockchain = data.blockchain ?? {}
  const perEvent = Array.isArray(blockchain.perEventResults) ? blockchain.perEventResults : []
  return (
    <>
      <CommonHeader envelope={envelope} />
      <ReportSection title="Executive Summary">
        <p className="text-xs leading-6 text-slate-700">
          Blockchain commitment coverage is <strong>{text(blockchain.overallCoverage)}</strong>.
          This report does not represent an unconfigured provider or missing transaction reference as a commitment mismatch.
        </p>
      </ReportSection>
      <ReportSection title="Key Metrics">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <ReportMetric label="Events inspected" value={blockchain.eventsInspected ?? 0} />
          <ReportMetric label="Verified commitments" value={blockchain.verifiedCommitmentCount ?? 0} />
          <ReportMetric label="Mismatches" value={blockchain.mismatchCount ?? 0} />
          <ReportMetric label="Unavailable" value={blockchain.unavailableCount ?? 0} />
        </div>
      </ReportSection>
      <ReportSection title="Per-Event Verification">
        <ReportTable
          headers={['Event', 'Institution', 'Transaction', 'Local hash', 'Lookup', 'Commitment', 'Overall']}
          rows={perEvent.map((event: any) => [
            event.eventId,
            event.institutionId,
            event.recordedTransactionReference ?? 'Not recorded',
            humanize(event.localHashIntegrity),
            humanize(event.transactionLookup),
            humanize(event.commitmentComparison),
            <StatusBadge key="assessment" label={humanize(event.overallAssessment)} tone={assessmentTone(event.overallAssessment)} />,
          ])}
        />
      </ReportSection>
    </>
  )
}

export function ExecutiveReport({ envelope }: { envelope: Envelope }) {
  const data = envelope.reportData
  const alerts = data.persistedAlerts ?? {}
  return (
    <>
      <CommonHeader envelope={envelope} />
      <ReportSection title="Executive Summary">
        <p className="text-xs leading-6 text-slate-700">
          This summary presents persisted database counts and bounded reporting-period statistics.
          It does not infer compliance or institutional misconduct from unavailable verification data.
        </p>
      </ReportSection>
      <ReportSection title="System Overview">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <ReportMetric label="Institutions" value={data.institutions ?? 0} />
          <ReportMetric label="Evidence records" value={data.evidence ?? 0} />
          <ReportMetric label="Custody events" value={data.custodyEvents ?? 0} />
        </div>
      </ReportSection>
      <ReportSection title="Transfer Activity">
        <ReportTable
          headers={['Metric', 'Count']}
          rows={[
            ['Total transfers', data.transferSummary?.total ?? 0],
            ['Accepted', data.transferSummary?.accepted ?? 0],
            ['Pending', data.transferSummary?.pending ?? 0],
            ['Overdue acknowledgements', data.transferSummary?.overdueAcknowledgements ?? 0],
          ]}
        />
      </ReportSection>
      <ReportSection title="Persisted Alert Breakdown">
        <ReportTable
          headers={['Category', 'Count']}
          rows={Object.entries(alerts.category ?? {}).map(([key, value]) => [humanize(key), String(value)])}
        />
        <div className="mt-4">
          <ReportTable
            headers={['Severity', 'Count']}
            rows={Object.entries(alerts.severity ?? {}).map(([key, value]) => [
              <StatusBadge key={key} label={humanize(key)} tone={assessmentTone(key)} />,
              String(value),
            ])}
          />
        </div>
      </ReportSection>
    </>
  )
}
