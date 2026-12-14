export type StationRole = 'ADMIN' | 'SUPERVISOR' | 'OFFICER' | 'TREASURY';

export interface StationUser {
  user_id: string;
  username: string;
  full_name: string;
  role: StationRole;
  bound_key_hash: string | null;
  is_active: boolean;
  institution_id?: string;
  created_at?: string;
}

export interface PeerInstitution {
  institution_id: string;
  institution_name: string;
  api_url: string;
  created_at: string;
}

export interface HealthResponse {
  status: string;
  institutionID?: string;
  institutionName?: string;
  role?: string;
  database?: string;
  dbConnected?: boolean;
}

export interface EvidenceItem {
  evidence_id: string;
  case_id: string;
  description: string;
  evidence_type: string;
  collection_date: string | null;
  location: string | null;
  collecting_officer: string | null;
  condition: string | null;
  seal_ref: string | null;
  file_path: string | null;
  file_hash: string | null;
  current_status: string;
  policy_id: string | null;
  asset_name: string | null;
  asset_unit: string | null;
  evidence_commitment: string | null;
  case_link_commitment: string | null;
  current_state_tx_id: string | null;
  current_state_output_index: number | null;
  current_version: string | number | null;
  on_chain_custodian: string | null;
  pending_recipient: string | null;
  verification_status: string;
  created_at: string;
  updated_at: string;
}

export interface CustodyEvent {
  event_id: string;
  evidence_id: string;
  event_type: string;
  from_institution: string;
  to_institution: string | null;
  officer_name: string | null;
  recorded_condition: string | null;
  event_timestamp: string;
  event_hash: string;
  signature: string;
  tx_id: string | null;
  tx_status: string;
}

export interface BlockchainStatusResponse {
  configured: boolean;
  message?: string;
  network?: string;
  institutionId?: string;
  treasuryAddress?: string;
  treasuryKeyHash?: string;
  registryPolicyId?: string;
  registryAddress?: string;
  evidencePolicyId?: string;
  evidenceAddress?: string;
}

export interface WalletConnectResponse {
  message: string;
  institutionId: string;
  cardanoAddress: string;
  paymentKeyHash: string;
  midnightAddress: string | null;
  ownershipVerified: boolean;
}

export interface TransactionOperation {
  operation_id: string;
  operation_type: string;
  evidence_id: string | null;
  event_id: string | null;
  unsigned_tx_cbor: string;
  signed_tx_cbor: string | null;
  expected_tx_id: string;
  submitted_tx_id: string | null;
  required_signers: string[];
  collected_signatures: Record<string, string>;
  status: string;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface PrepareOperationResponse {
  operationId: string;
  transactionId: string;
  unsignedTx: string;
  requiredSigners: string[];
  status: string;
  registryAssetUnit?: string;
  assetUnit?: string;
}
