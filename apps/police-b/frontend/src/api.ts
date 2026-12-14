import type {
  BlockchainStatusResponse,
  CustodyEvent,
  EvidenceItem,
  HealthResponse,
  PeerInstitution,
  PrepareOperationResponse,
  StationRole,
  StationUser,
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

const TOKEN_STORAGE_KEY = `evitrace_token_${STATION_CONFIG.institutionId}`;

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  withAuth = true
): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (withAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(`${STATION_CONFIG.apiBaseUrl}${path}`, {
    ...init,
    headers,
  });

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
  return requestJson<HealthResponse>('/api/health', undefined, false);
}

export function loginStationUser(username: string, password: string) {
  return requestJson<{ token: string; user: StationUser }>(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    },
    false
  );
}

export function fetchCurrentUser() {
  return requestJson<{ user: StationUser }>('/api/auth/me');
}

export function fetchStationUsers() {
  return requestJson<{ users: StationUser[] }>('/api/auth/users');
}

export function createStationUser(payload: {
  username: string;
  full_name: string;
  role: StationRole;
  password: string;
  bound_key_hash?: string;
}) {
  return requestJson<{ user: StationUser }>('/api/auth/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateStationUser(
  userId: string,
  payload: {
    full_name?: string;
    role?: StationRole;
    bound_key_hash?: string | null;
    is_active?: boolean;
    password?: string;
  }
) {
  return requestJson<{ user: StationUser }>(
    `/api/auth/users/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export function fetchPeerInstitutions() {
  return requestJson<{ institutions: PeerInstitution[] }>(
    '/api/auth/institutions'
  );
}

export function upsertPeerInstitution(payload: {
  institution_id: string;
  institution_name: string;
  api_url: string;
  api_key?: string;
}) {
  return requestJson<{ institution: PeerInstitution }>(
    '/api/auth/institutions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export function fetchBlockchainStatus() {
  return requestJson<BlockchainStatusResponse>('/api/blockchain/status');
}

export function fetchOperationsList() {
  return requestJson<{ count: number; operations: TransactionOperation[] }>(
    '/api/blockchain/operations'
  );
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
}) {
  return requestJson<WalletConnectResponse>(
    '/api/wallet/connect',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    false
  );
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

export function prepareUpdateSupervisor(newSupervisorKeyHash: string) {
  return requestJson<PrepareOperationResponse>(
    '/api/blockchain/registry/update',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ new_supervisor: newSupervisorKeyHash }),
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
