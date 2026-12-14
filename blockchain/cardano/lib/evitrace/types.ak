use aiken/crypto.{VerificationKeyHash}
use cardano/assets.{PolicyId}
use cardano/transaction.{OutputReference}

// Supported institutional categories
pub type InstitutionKind {
  Police
  GovernmentAnalyst
}

// Current state of an institutional supervisor registry.
pub type SupervisorRegistryDatum {
  supervisor: VerificationKeyHash,
  version: Int,
}

// Registry NFT initialization action
pub type RegistryMintAction {
  InitializeRegistry
}

// Registry supervisor replacement action 
pub type RegistrySpendAction {
  UpdateSupervisor { new_supervisor: VerificationKeyHash }
}

// Trusted configuration for a participating institutions\
pub type Institution {
  kind: InstitutionKind,
  treasury: VerificationKeyHash,
  registry_policy_id: PolicyId,
  registry_asset_name: ByteArray,
}

// Current on-chain state of an evidence item
pub type EvidenceDatum {
  asset_name: ByteArray,
  case_link_commitment: ByteArray,
  evidence_commitment: ByteArray,
  custodian: VerificationKeyHash,
  assigned_examiner: Option<VerificationKeyHash>,
  pending_recipient: Option<VerificationKeyHash>,
  report_commitment: Option<ByteArray>,
  event_commitment: ByteArray,
  version: Int,
}

// Evidence NFT registration action
pub type EvidenceMintAction {
  RegisterEvidence { seed: OutputReference, officer: VerificationKeyHash }
}

// Permitted evidence state transition actions
pub type EvidenceSpendAction {
  InitiateTransfer {
    officer: VerificationKeyHash,
    recipient: VerificationKeyHash,
    event_commitment: ByteArray,
  }

  AcceptTransfer { officer: VerificationKeyHash, event_commitment: ByteArray }

  AssignExaminer {
    officer: VerificationKeyHash,
    examiner: VerificationKeyHash,
    event_commitment: ByteArray,
  }

  RecordReport {
    examiner: VerificationKeyHash,
    report_commitment: ByteArray,
    event_commitment: ByteArray,
  }
}
