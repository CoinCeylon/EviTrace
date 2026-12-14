import type {
  BlockchainStatusResponse,
  CustodyEvent,
  EvidenceItem,
  HealthResponse,
  PrepareOperationResponse,
  TransactionOperation,
  WalletConnectResponse,
} from './types';

export const STATION_CONFIG = {
  institutionId: import.meta.env.VITE_INSTITUTION_ID || 'POLICE_A',
  institutionName: import.meta.env.VITE_INSTITUTION_NAME || 'Police Station A',
  apiBaseUrl: (
    import.meta.env.VITE_API_BASE_URL || 'https://evitrace-24wx.onrender.com'
  ).replace(/\/+$/, ''),
  peerInstitutions: (
    import.meta.env.VITE_PEER_INSTITUTIONS || 'POLICE_B,GAD'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${STATION_CONFIG.apiBaseUrl}${path}`, init);
  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  if (!response.ok) {
    const message =
      (typeof data.error === 'string' && data.error) ||
      (typeof data.message === 'string' && data.message) ||
      `Request failed (${response.status})`;
    throw new Error(message);
  }

  return data as T;
}

export function fetchHealth() {
  return requestJson<HealthResponse>('/api/health');
}

export function fetchBlockchainStatus() {
  return requestJson<BlockchainStatusResponse>('/api/blockchain/status');
}

export function fetchEvidenceList() {
  return requestJson<{ count: number; evidence: EvidenceItem[] }>(
    '/api/evidence'
  );
}

export function fetchEvidenceDetail(evidenceId: string) {
  return requestJson<{ evidence: EvidenceItem; events: CustodyEvent[] }>(
    `/api/evidence/${encodeURIComponent(evidenceId)}`
  );
}

export function registerEvidence(formData: FormData) {
  return requestJson<{
    message: string;
    evidence: EvidenceItem;
    initialEvent: CustodyEvent;
  }>('/api/evidence', {
    method: 'POST',
    body: formData,
  });
}

export function initiateTransfer(
  evidenceId: string,
  body: {
    to_institution: string;
    officer_name: string;
    recorded_condition?: string;
  }
) {
  return requestJson<{
    message: string;
    evidence: EvidenceItem;
    event: CustodyEvent;
    peerNotification?: { delivered: boolean; error?: string };
  }>(`/api/evidence/${encodeURIComponent(evidenceId)}/transfer/initiate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function receiveTransfer(
  evidenceId: string,
  body: {
    from_institution: string;
    officer_name: string;
    recorded_condition?: string;
  }
) {
  return requestJson<{
    message: string;
    evidence: EvidenceItem;
    event: CustodyEvent;
    peerAcknowledgement?: { delivered: boolean; error?: string };
  }>(`/api/evidence/${encodeURIComponent(evidenceId)}/transfer/receive`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function verifyWalletWithBackend(payload: {
  cardanoAddress: string;
  cardanoNetworkId: number;
  midnightAddress?: string;
  midnightConnection?: { status: string; networkId: string };
}) {
  return requestJson<WalletConnectResponse>('/api/wallet/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function prepareInitializeRegistry(initialSupervisorKeyHash: string) {
  return requestJson<PrepareOperationResponse>(
    '/api/blockchain/registry/initialize',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initial_supervisor: initialSupervisorKeyHash }),
    }
  );
}

export function prepareMintEvidence(
  evidenceId: string,
  officerKeyHash: string
) {
  return requestJson<PrepareOperationResponse>(
    `/api/blockchain/evidence/${encodeURIComponent(evidenceId)}/register`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ officer_key_hash: officerKeyHash }),
    }
  );
}

export function prepareBlockchainTransfer(
  evidenceId: string,
  officerKeyHash: string,
  recipientInstitutionId: string
) {
  return requestJson<PrepareOperationResponse>(
    `/api/blockchain/evidence/${encodeURIComponent(evidenceId)}/transfer/initiate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        officer_key_hash: officerKeyHash,
        recipient_institution_id: recipientInstitutionId,
      }),
    }
  );
}

export function prepareBlockchainAccept(
  evidenceId: string,
  officerKeyHash: string
) {
  return requestJson<PrepareOperationResponse>(
    `/api/blockchain/evidence/${encodeURIComponent(evidenceId)}/transfer/accept`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ officer_key_hash: officerKeyHash }),
    }
  );
}

export function fetchOperation(operationId: string) {
  return requestJson<TransactionOperation>(
    `/api/blockchain/transactions/${encodeURIComponent(operationId)}`
  );
}

export function attachOperationWitness(
  operationId: string,
  witnessCbor: string
) {
  return requestJson<TransactionOperation>(
    `/api/blockchain/transactions/${encodeURIComponent(operationId)}/witnesses`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ witnessCbor }),
    }
  );
}

export function submitOperation(operationId: string) {
  return requestJson<{ txId?: string; status?: string }>(
    `/api/blockchain/transactions/${encodeURIComponent(operationId)}/submit`,
    { method: 'POST' }
  );
}
