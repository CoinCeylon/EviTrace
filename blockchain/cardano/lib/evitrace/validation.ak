use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/primitive/bytearray
use cardano/address.{Script, VerificationKey}
use cardano/assets.{PolicyId}
use cardano/transaction.{Output, OutputReference, Transaction}
use evitrace/types.{EvidenceDatum}

// Validate the length of a cryptographic commitment
pub fn valid_commitment(commitment: ByteArray) -> Bool {
  bytearray.length(commitment) == 32
}

// Validate the structural integrity of an evidence datum
pub fn valid_evidence_datum(datum: EvidenceDatum) -> Bool {
  and {
    bytearray.length(datum.asset_name) == 32,
    valid_commitment(datum.case_link_commitment),
    valid_commitment(datum.evidence_commitment),
    valid_commitment(datum.event_commitment),
    bytearray.length(datum.custodian) == 28,
    datum.version >= 0,
    when datum.pending_recipient is {
      None -> True
      Some(recipient) -> and {
          bytearray.length(recipient) == 28,
          recipient != datum.custodian,
        }
    },
    when datum.assigned_examiner is {
      None -> True
      Some(examiner) -> and {
          bytearray.length(examiner) == 28,
          examiner != datum.custodian,
        }
    },
    when datum.report_commitment is {
      None -> True
      Some(commitment) -> valid_commitment(commitment)
    },
  }
}

// Reject unrelated transaction operations
pub fn valid_transaction_operations(transaction: Transaction) -> Bool {
  and {
    transaction.withdrawals == [],
    transaction.certificates == [],
    transaction.proposal_procedures == [],
    transaction.votes == [],
    transaction.treasury_donation == None,
  }
}

// Require treasury only funding expect for the state input
pub fn valid_funding_inputs(
  treasury: VerificationKeyHash,
  state_ref: Option<OutputReference>,
  transaction: Transaction,
) -> Bool {
  and {
    list.any(
      transaction.inputs,
      fn(input) {
        input.output.address.payment_credential == VerificationKey(treasury)
      },
    ),
    list.all(
      transaction.inputs,
      fn(input) {
        or {
          Some(input.output_reference) == state_ref,
          input.output.address.payment_credential == VerificationKey(treasury),
        }
      },
    ),
  }
}

// Find exactly one output containing the evidence NFT
pub fn find_evidence_output(
  policy_id: PolicyId,
  asset_name: ByteArray,
  transaction: Transaction,
) -> Output {
  let matching_outputs = list.filter(
    transaction.outputs,
    fn(output) { assets.quantity_of(output.value, policy_id, asset_name) == 1 },
  )

  expect [evidence_output] = matching_outputs

  evidence_output
}

// Validate the caninical evidence scripts address and value
pub fn valid_evidence_output(
  output: Output,
  policy_id: PolicyId,
  asset_name: ByteArray,
) -> Bool {
  and {
    output.address.payment_credential == Script(policy_id),
    output.address.stake_credential == None,
    output.value == assets.add(
      assets.from_lovelace(assets.lovelace_of(output.value)),
      policy_id,
      asset_name,
      1,
    ),
  }
}

// Restrict all remaining outputs to the treasury wallet
pub fn valid_change_outputs(
  treasury: VerificationKeyHash,
  evidence_output: Output,
  transaction: Transaction,
) -> Bool {
  list.all(
    transaction.outputs,
    fn(output) {
      or {
        output == evidence_output,
        output.address.payment_credential == VerificationKey(treasury),
      }
    },
  )
}
