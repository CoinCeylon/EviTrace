use aiken/crypto.{VerificationKeyHash}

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
