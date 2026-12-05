use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/primitive/bytearray
use cardano/address.{Address, Script, VerificationKey}
use cardano/assets.{PolicyId}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use evitrace/assets as evitrace_assets
use evitrace/authorization
use evitrace/types.{
  AcceptTransfer, AssignExaminer, EvidenceDatum, EvidenceMintAction,
  EvidenceSpendAction, GovernmentAnalyst, InitiateTransfer, Institution, Police,
  RecordReport, RegisterEvidence, SupervisorRegistryDatum,
}
use evitrace/validation

validator evidence(institutions: List<Institution>) {
  mint(
    redeemer: EvidenceMintAction,
    policy_id: PolicyId,
    transaction: Transaction,
  ) {
    // Validate the trusted institution configuration.
    expect authorization.valid_institutions(institutions)

    let RegisterEvidence { seed, officer } = redeemer

    // Require consumption of the unique registration seed.
    expect Some(seed_input) = list.find(
      transaction.inputs,
      fn(input) { input.output_reference == seed },
    )

    // Identify the registering institution from the seed owner.
    expect VerificationKey(treasury) = seed_input.output.address.payment_credential

    let institution = authorization.find_institution(institutions, treasury)

    // Only police institutions may register new evidence.
    expect institution.kind == Police

    // Require officer, current supervisor and treasury approval.
    expect authorization.authorize_operation(institution, officer, transaction)

    // Enforce treasury-only funding.
    expect validation.valid_funding_inputs(treasury, None, transaction)

    // Reject unrelated transaction operations.
    expect validation.valid_transaction_operations(transaction)

    // Derive the unique evidence NFT asset name.
    let asset_name = evitrace_assets.derive_asset_name(seed)

    // Allow exactly one evidence NFT.
    expect transaction.mint == assets.from_asset(policy_id, asset_name, 1)

    // Locate the newly created evidence output.
    let evidence_output = validation.find_evidence_output(
      policy_id,
      asset_name,
      transaction,
    )

    // Verify the canonical script address and NFT value.
    expect
      validation.valid_evidence_output(evidence_output, policy_id, asset_name)

    // Restrict all remaining outputs to the treasury.
    expect
      validation.valid_change_outputs(treasury, evidence_output, transaction)

    // Decode the initial evidence datum.
    expect InlineDatum(raw_datum) = evidence_output.datum

    expect initial_datum: EvidenceDatum = raw_datum

    // Validate the structure of the initial evidence datum.
    expect validation.valid_evidence_datum(initial_datum)

    // Enforce the permitted initial evidence state.
    and {
      initial_datum.asset_name == asset_name,
      initial_datum.custodian == treasury,
      initial_datum.pending_recipient == None,
      initial_datum.assigned_examiner == None,
      initial_datum.report_commitment == None,
      initial_datum.version == 0,
    }
  }

  spend(
    datum: Option<EvidenceDatum>,
    redeemer: EvidenceSpendAction,
    own_ref: OutputReference,
    transaction: Transaction,
  ) {
    // Validate the trusted institution configuration.
    expect authorization.valid_institutions(institutions)

    // Resolve the consumed evidence UTxO.
    expect Some(evidence_input) = list.find(
      transaction.inputs,
      fn(input) { input.output_reference == own_ref },
    )

    let input_output = evidence_input.output

    // Resolve the evidence validator's own policy ID.
    expect Script(policy_id) = input_output.address.payment_credential

    // Authenticate and decode the current evidence datum.
    expect Some(current_datum) = datum

    expect InlineDatum(raw_datum) = input_output.datum

    expect input_datum: EvidenceDatum = raw_datum

    expect current_datum == input_datum

    expect validation.valid_evidence_datum(current_datum)

    // Authenticate the genuine evidence NFT.
    expect
      validation.valid_evidence_output(
        input_output,
        policy_id,
        current_datum.asset_name,
      )

    // Resolve the current custodial institution.
    let current_institution = authorization.find_institution(
      institutions,
      current_datum.custodian,
    )

    // Only GAD custody may contain an active examiner assignment
    expect
      current_institution.kind == GovernmentAnalyst || current_datum.assigned_examiner == None

    // Reject minting, burning and unrelated operations.
    expect transaction.mint == assets.zero

    expect validation.valid_transaction_operations(transaction)

    // Resolve the acting institution and expected next state.
    let (acting_institution, operational_signer, expected_datum) = when
      redeemer
    is {
      InitiateTransfer { officer, recipient, event_commitment } -> {
        // Prevent concurrent and self-directed transfers.
        expect current_datum.pending_recipient == None

        expect recipient != current_datum.custodian

        // Require a trusted recipient institution.
        let recipient_institution = authorization.find_institution(
          institutions,
          recipient,
        )

        let next_datum = EvidenceDatum {
          ..current_datum,
          pending_recipient: Some(recipient_institution.treasury),
          event_commitment,
          version: current_datum.version + 1,
        }

        (current_institution, officer, next_datum)
      }

      AcceptTransfer { officer, event_commitment } -> {
        // Require an existing pending transfer.
        expect Some(recipient) = current_datum.pending_recipient

        // Resolve the authorized receiving institution.
        let recipient_institution = authorization.find_institution(
          institutions,
          recipient,
        )

        // Transfer custody to the intended recipient.
        let next_datum = EvidenceDatum {
          ..current_datum,
          custodian: recipient_institution.treasury,
          pending_recipient: None,
          assigned_examiner: None,
          event_commitment,
          version: current_datum.version + 1,
        }

        (recipient_institution, officer, next_datum)
      }

      AssignExaminer { officer, examiner, event_commitment } -> {
        // Only GAD may assign an examiner
        expect current_institution.kind == GovernmentAnalyst

        // Evidence must not be awaiting an externam transfer
        expect current_datum.pending_recipient == None

        // Prevent reassignment after a report has been recorded
        expect current_datum.report_commitment == None

        // Validare the appointed examiner's key hash
        expect bytearray.length(examiner) == 28

        // Resolve the current institutional supervisor
        let supervisor = authorization.resolve_supervisor(
          current_institution,
          transaction,
        )

        // Enforce seperation between operational roles
        expect examiner != officer
        expect examiner != supervisor

        expect examiner != current_institution.treasury

        // Prevent redundant assignment of the same examiner
        expect current_datum.assigned_examiner != Some(examiner)

        // Record the authorized examiner assignment
        let next_datum = EvidenceDatum {
          ..current_datum,
          assigned_examiner: Some(examiner),
          event_commitment,
          version: current_datum.version + 1,
        }

        (current_institution, officer, next_datum)
      }

      RecordReport { examiner, report_commitment, event_commitment } -> {
        // Only the current Government Analyst custodian
        // may record a report.
        expect current_institution.kind == GovernmentAnalyst

        expect current_datum.pending_recipient == None

        // Prevent overwriting an existing report.
        expect current_datum.report_commitment == None

        // Only the assigned examiner may record the report
        expect current_datum.assigned_examiner == Some(examiner)

        let next_datum = EvidenceDatum {
          ..current_datum,
          report_commitment: Some(report_commitment),
          event_commitment,
          version: current_datum.version + 1,
        }

        (current_institution, examiner, next_datum)
      }
    }

    // Validate the expected next state.
    expect validation.valid_evidence_datum(expected_datum)

    // Require a new event commitment for every transition.
    expect expected_datum.event_commitment != current_datum.event_commitment

    // Require three distinct institutional signing keys.
    expect
      authorization.authorize_operation(
        acting_institution,
        operational_signer,
        transaction,
      )

    // Require funding from the acting institution's treasury.
    expect
      validation.valid_funding_inputs(
        acting_institution.treasury,
        Some(own_ref),
        transaction,
      )

    // Locate the continuing evidence output.
    let continuing_output = validation.find_evidence_output(
      policy_id,
      current_datum.asset_name,
      transaction,
    )

    // Preserve the evidence NFT and canonical script address.
    expect
      validation.valid_evidence_output(
        continuing_output,
        policy_id,
        current_datum.asset_name,
      )

    expect continuing_output.address == input_output.address

    // Preserve the ADA locked within the evidence UTxO.
    expect
      assets.lovelace_of(continuing_output.value) >= assets.lovelace_of(
        input_output.value,
      )

    // Restrict all remaining outputs to the acting treasury.
    expect
      validation.valid_change_outputs(
        acting_institution.treasury,
        continuing_output,
        transaction,
      )

    // Decode the actual continuing evidence datum.
    expect InlineDatum(new_raw_datum) = continuing_output.datum

    expect new_datum: EvidenceDatum = new_raw_datum

    // Accept only the exact authorized state transition.
    new_datum == expected_datum
  }

  else(_) {
    fail
  }
}

// Test Fixtures

// Police A identities
const test_police_a_treasury: VerificationKeyHash =
  #"11111111111111111111111111111111111111111111111111111111"

const test_police_a_supervisor: VerificationKeyHash =
  #"22222222222222222222222222222222222222222222222222222222"

const test_police_a_officer: VerificationKeyHash =
  #"33333333333333333333333333333333333333333333333333333333"

// Police B identities
const test_police_b_treasury: VerificationKeyHash =
  #"44444444444444444444444444444444444444444444444444444444"

const test_police_b_supervisor: VerificationKeyHash =
  #"55555555555555555555555555555555555555555555555555555555"

const test_police_b_officer: VerificationKeyHash =
  #"66666666666666666666666666666666666666666666666666666666"

// Government Analyst identities
const test_gad_treasury: VerificationKeyHash =
  #"77777777777777777777777777777777777777777777777777777777"

const test_gad_supervisor: VerificationKeyHash =
  #"88888888888888888888888888888888888888888888888888888888"

const test_gad_officer: VerificationKeyHash =
  #"99999999999999999999999999999999999999999999999999999999"

// Evidence validator identity
const test_evidence_policy: PolicyId =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

// Supervisor Registry policy IDs
const test_police_a_registry_policy: PolicyId =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const test_police_b_registry_policy: PolicyId =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

const test_gad_registry_policy: PolicyId =
  #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddd"

// Supervisor registry asset name
const test_police_a_registry_name: ByteArray =
  #"1111111111111111111111111111111111111111111111111111111111111111"

const test_police_b_registry_name: ByteArray =
  #"2222222222222222222222222222222222222222222222222222222222222222"

const test_gad_registry_name: ByteArray =
  #"3333333333333333333333333333333333333333333333333333333333333333"

// Evidence commitments
const test_case_link_commitment: ByteArray =
  #"4444444444444444444444444444444444444444444444444444444444444444"

const test_evidence_commitment: ByteArray =
  #"5555555555555555555555555555555555555555555555555555555555555555"

const test_registration_event: ByteArray =
  #"6666666666666666666666666666666666666666666666666666666666666666"

// Unique registration seed
const test_seed: OutputReference =
  OutputReference {
    transaction_id: #"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
    output_index: 0,
  }

fn test_police_a() -> Institution {
  Institution {
    kind: Police,
    treasury: test_police_a_treasury,
    registry_policy_id: test_police_a_registry_policy,
    registry_asset_name: test_police_a_registry_name,
  }
}

fn test_police_b() -> Institution {
  Institution {
    kind: Police,
    treasury: test_police_b_treasury,
    registry_policy_id: test_police_b_registry_policy,
    registry_asset_name: test_police_b_registry_name,
  }
}

fn test_gad() -> Institution {
  Institution {
    kind: GovernmentAnalyst,
    treasury: test_gad_treasury,
    registry_policy_id: test_gad_registry_policy,
    registry_asset_name: test_gad_registry_name,
  }
}

fn test_institutions() -> List<Institution> {
  [test_police_a(), test_police_b(), test_gad()]
}

// Construct a treasury wallet address.
fn test_wallet_address(key_hash: VerificationKeyHash) -> Address {
  Address {
    payment_credential: VerificationKey(key_hash),
    stake_credential: None,
  }
}

// Construct a canonical script address.
fn test_script_address(policy_id: PolicyId) -> Address {
  Address { payment_credential: Script(policy_id), stake_credential: None }
}

// Construct a treasury funding input.
fn test_treasury_input(
  treasury: VerificationKeyHash,
  output_ref: OutputReference,
  lovelace: Int,
) -> Input {
  Input {
    output_reference: output_ref,
    output: Output {
      address: test_wallet_address(treasury),
      value: assets.from_lovelace(lovelace),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

// Construct a supervisor registry reference input.
fn test_registry_input(
  institution: Institution,
  supervisor: VerificationKeyHash,
  output_ref: OutputReference,
) -> Input {
  let registry_datum = SupervisorRegistryDatum { supervisor, version: 0 }

  Input {
    output_reference: output_ref,
    output: Output {
      address: test_script_address(institution.registry_policy_id),
      value: assets.add(
        assets.from_lovelace(3000000),
        institution.registry_policy_id,
        institution.registry_asset_name,
        1,
      ),
      datum: InlineDatum(registry_datum),
      reference_script: None,
    },
  }
}

fn valid_evidence_mint_transaction() -> Transaction {
  let institution = test_police_a()

  let asset_name = evitrace_assets.derive_asset_name(test_seed)

  let seed_input = test_treasury_input(
    test_police_a_treasury,
    test_seed,
    20000000,
  )

  let registry_ref = OutputReference {
    transaction_id: #"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
    output_index: 0,
  }

  let registry_input = test_registry_input(
    institution,
    test_police_a_supervisor,
    registry_ref,
  )

  let initial_datum = EvidenceDatum {
    asset_name,
    case_link_commitment: test_case_link_commitment,
    evidence_commitment: test_evidence_commitment,
    custodian: test_police_a_treasury,
    pending_recipient: None,
    assigned_examiner: None,
    report_commitment: None,
    event_commitment: test_registration_event,
    version: 0,
  }

  let evidence_output = Output {
    address: test_script_address(test_evidence_policy),
    value: assets.add(
      assets.from_lovelace(3000000),
      test_evidence_policy,
      asset_name,
      1,
    ),
    datum: InlineDatum(initial_datum),
    reference_script: None,
  }

  let treasury_change = Output {
    address: test_wallet_address(test_police_a_treasury),
    value: assets.from_lovelace(16500000),
    datum: NoDatum,
    reference_script: None,
  }

  Transaction {
    ..transaction.placeholder,
    inputs: [seed_input],
    reference_inputs: [registry_input],
    outputs: [evidence_output, treasury_change],
    fee: 500000,
    mint: assets.from_asset(test_evidence_policy, asset_name, 1),
    extra_signatories: [
      test_police_a_officer, test_police_a_supervisor, test_police_a_treasury,
    ],
  }
}

// Evidence minting tests

fn validate_evidence_registration(transaction: Transaction) -> Bool {
  let action = RegisterEvidence {
    seed: test_seed,
    officer: test_police_a_officer,
  }

  evidence.mint(test_institutions(), action, test_evidence_policy, transaction)
}

test valid_institution_configuration() {
  authorization.valid_institutions(test_institutions())
}

test valid_evidence_registration() {
  validate_evidence_registration(valid_evidence_mint_transaction())
}

test reject_registration_missing_officer() fail {
  let tx = valid_evidence_mint_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_police_a_supervisor, test_police_a_treasury],
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_missing_supervisor() fail {
  let tx = valid_evidence_mint_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_police_a_officer, test_police_a_treasury],
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_missing_treasury() fail {
  let tx = valid_evidence_mint_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_police_a_officer, test_police_a_supervisor],
  }

  validate_evidence_registration(invalid_tx)
}

// Institution configuration tests

test reject_empty_institution_configuration() {
  !authorization.valid_institutions([])
}

test reject_duplicate_treasury_identity() {
  let police_a = test_police_a()

  let invalid_police_b = Institution {
    ..test_police_b(),
    treasury: police_a.treasury,
  }

  !authorization.valid_institutions([police_a, invalid_police_b, test_gad()])
}

test reject_duplicate_registry_policy() {
  let police_a = test_police_a()

  let invalid_police_b = Institution {
    ..test_police_b(),
    registry_policy_id: police_a.registry_policy_id,
  }

  !authorization.valid_institutions([police_a, invalid_police_b, test_gad()])
}

// Supervisor registry authentication tests
test reject_registration_missing_registry() fail {
  let tx = valid_evidence_mint_transaction()

  let invalid_tx = Transaction { ..tx, reference_inputs: [] }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_fake_registry_nft() fail {
  let tx = valid_evidence_mint_transaction()

  expect [registry_input] = tx.reference_inputs

  let invalid_output = Output {
    ..registry_input.output,
    value: assets.from_lovelace(3000000),
  }

  let invalid_input = Input { ..registry_input, output: invalid_output }

  let invalid_tx = Transaction { ..tx, reference_inputs: [invalid_input] }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_wrong_registry_address() fail {
  let tx = valid_evidence_mint_transaction()

  expect [registry_input] = tx.reference_inputs

  let invalid_output = Output {
    ..registry_input.output,
    address: test_wallet_address(test_police_a_treasury),
  }

  let invalid_input = Input { ..registry_input, output: invalid_output }

  let invalid_tx = Transaction { ..tx, reference_inputs: [invalid_input] }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_wrong_institution_registry() fail {
  let tx = valid_evidence_mint_transaction()

  expect [registry_input] = tx.reference_inputs

  let wrong_registry = test_registry_input(
    test_police_b(),
    test_police_b_supervisor,
    registry_input.output_reference,
  )

  let invalid_tx = Transaction { ..tx, reference_inputs: [wrong_registry] }

  validate_evidence_registration(invalid_tx)
}

// Signing role seperation tests
test reject_registration_officer_as_supervisor() fail {
  let tx = valid_evidence_mint_transaction()

  let action = RegisterEvidence {
    seed: test_seed,
    officer: test_police_a_supervisor,
  }

  evidence.mint(test_institutions(), action, test_evidence_policy, tx)
}

test reject_registration_officer_as_treasury() fail {
  let tx = valid_evidence_mint_transaction()

  let action = RegisterEvidence {
    seed: test_seed,
    officer: test_police_a_treasury,
  }

  evidence.mint(test_institutions(), action, test_evidence_policy, tx)
}

test reject_registration_missing_seed() fail {
  let tx = valid_evidence_mint_transaction()

  let invalid_tx = Transaction { ..tx, inputs: [] }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_multiple_nfts() fail {
  let tx = valid_evidence_mint_transaction()

  let asset_name = evitrace_assets.derive_asset_name(test_seed)

  let invalid_tx = Transaction {
    ..tx,
    mint: assets.from_asset(test_evidence_policy, asset_name, 2),
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_wrong_asset_name() fail {
  let tx = valid_evidence_mint_transaction()

  let invalid_tx = Transaction {
    ..tx,
    mint: assets.from_asset(test_evidence_policy, test_case_link_commitment, 1),
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_nft_burning() fail {
  let tx = valid_evidence_mint_transaction()

  let asset_name = evitrace_assets.derive_asset_name(test_seed)

  let invalid_tx = Transaction {
    ..tx,
    mint: assets.from_asset(test_evidence_policy, asset_name, -1),
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_with_assigned_examiner() fail {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, treasury_change] = tx.outputs

  expect InlineDatum(raw_datum) = evidence_output.datum

  expect initial_datum: EvidenceDatum = raw_datum

  let invalid_datum = EvidenceDatum {
    ..initial_datum,
    assigned_examiner: Some(test_gad_officer),
  }

  let invalid_output = Output {
    ..evidence_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..tx,
    outputs: [invalid_output, treasury_change],
  }

  validate_evidence_registration(invalid_tx)
}

// Evidence output security tests

test reject_registration_nft_sent_to_wallet() fail {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, treasury_change] = tx.outputs

  let invalid_output = Output {
    ..evidence_output,
    address: test_wallet_address(test_police_a_treasury),
  }

  let invalid_tx = Transaction {
    ..tx,
    outputs: [invalid_output, treasury_change],
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_wrong_script_address() fail {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, treasury_change] = tx.outputs

  let invalid_output = Output {
    ..evidence_output,
    address: test_script_address(test_police_a_registry_policy),
  }

  let invalid_tx = Transaction {
    ..tx,
    outputs: [invalid_output, treasury_change],
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_extra_output_assets() fail {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, treasury_change] = tx.outputs

  let invalid_output = Output {
    ..evidence_output,
    value: assets.add(
      evidence_output.value,
      test_police_a_registry_policy,
      test_police_a_registry_name,
      1,
    ),
  }

  let invalid_tx = Transaction {
    ..tx,
    outputs: [invalid_output, treasury_change],
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_missing_inline_datum() fail {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, treasury_change] = tx.outputs

  let invalid_output = Output { ..evidence_output, datum: NoDatum }

  let invalid_tx = Transaction {
    ..tx,
    outputs: [invalid_output, treasury_change],
  }

  validate_evidence_registration(invalid_tx)
}

// initial evidence datum security tests

fn test_initial_evidence_datum() -> EvidenceDatum {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, _] = tx.outputs

  expect InlineDatum(raw_datum) = evidence_output.datum

  expect datum: EvidenceDatum = raw_datum

  datum
}

fn mint_transaction_with_datum(datum: EvidenceDatum) -> Transaction {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, treasury_change] = tx.outputs

  let updated_output = Output { ..evidence_output, datum: InlineDatum(datum) }

  Transaction { ..tx, outputs: [updated_output, treasury_change] }
}

test reject_registration_wrong_initial_version() fail {
  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    version: 1,
  }

  validate_evidence_registration(mint_transaction_with_datum(invalid_datum))
}

test reject_registration_negative_version() fail {
  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    version: -1,
  }

  validate_evidence_registration(mint_transaction_with_datum(invalid_datum))
}

test reject_registration_wrong_custodian() fail {
  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    custodian: test_police_b_treasury,
  }

  validate_evidence_registration(mint_transaction_with_datum(invalid_datum))
}

test reject_registration_pending_transfer() fail {
  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    pending_recipient: Some(test_gad_treasury),
  }

  validate_evidence_registration(mint_transaction_with_datum(invalid_datum))
}

test reject_registration_existing_report() fail {
  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    report_commitment: Some(test_registration_event),
  }

  validate_evidence_registration(mint_transaction_with_datum(invalid_datum))
}

test reject_registration_invalid_case_commitment() fail {
  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    case_link_commitment: #"abcd",
  }

  validate_evidence_registration(mint_transaction_with_datum(invalid_datum))
}

test reject_registration_invalid_evidence_commitment() fail {
  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    evidence_commitment: #"abcd",
  }

  validate_evidence_registration(mint_transaction_with_datum(invalid_datum))
}

test reject_registration_invalid_event_commitment() fail {
  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    event_commitment: #"abcd",
  }

  validate_evidence_registration(mint_transaction_with_datum(invalid_datum))
}

// Treasury funding security tests

test reject_registration_non_treasury_funding() fail {
  let tx = valid_evidence_mint_transaction()

  let funding_ref = OutputReference {
    transaction_id: test_seed.transaction_id,
    output_index: 1,
  }

  let invalid_funding = test_treasury_input(
    test_police_a_officer,
    funding_ref,
    5000000,
  )

  let invalid_tx = Transaction { ..tx, inputs: [invalid_funding, ..tx.inputs] }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_unauthorized_change() fail {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, treasury_change] = tx.outputs

  let invalid_change = Output {
    ..treasury_change,
    address: test_wallet_address(test_police_a_officer),
  }

  let invalid_tx = Transaction {
    ..tx,
    outputs: [evidence_output, invalid_change],
  }

  validate_evidence_registration(invalid_tx)
}

test accept_registration_multiple_treasury_inputs() {
  let tx = valid_evidence_mint_transaction()

  expect [evidence_output, treasury_change] = tx.outputs

  let funding_ref = OutputReference {
    transaction_id: test_seed.transaction_id,
    output_index: 1,
  }

  let additional_funding = test_treasury_input(
    test_police_a_treasury,
    funding_ref,
    5000000,
  )

  let updated_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(21500000),
  }

  let valid_tx = Transaction {
    ..tx,
    inputs: [additional_funding, ..tx.inputs],
    outputs: [evidence_output, updated_change],
  }

  validate_evidence_registration(valid_tx)
}

// Institution permission tests

test reject_gad_evidence_registration() fail {
  let tx = valid_evidence_mint_transaction()

  expect [registry_input] = tx.reference_inputs

  expect [evidence_output, treasury_change] = tx.outputs

  let gad_seed_input = test_treasury_input(
    test_gad_treasury,
    test_seed,
    20000000,
  )

  let gad_registry = test_registry_input(
    test_gad(),
    test_gad_supervisor,
    registry_input.output_reference,
  )

  let gad_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    custodian: test_gad_treasury,
  }

  let updated_evidence_output = Output {
    ..evidence_output,
    datum: InlineDatum(gad_datum),
  }

  let updated_change = Output {
    ..treasury_change,
    address: test_wallet_address(test_gad_treasury),
  }

  let invalid_tx = Transaction {
    ..tx,
    inputs: [gad_seed_input],
    reference_inputs: [gad_registry],
    outputs: [updated_evidence_output, updated_change],
    extra_signatories: [
      test_gad_officer, test_gad_supervisor, test_gad_treasury,
    ],
  }

  let action = RegisterEvidence { seed: test_seed, officer: test_gad_officer }

  evidence.mint(test_institutions(), action, test_evidence_policy, invalid_tx)
}

// Unrelated transaction operation tests

test reject_registration_unrelated_minting() fail {
  let tx = valid_evidence_mint_transaction()

  let invalid_tx = Transaction {
    ..tx,
    mint: assets.add(
      tx.mint,
      test_police_b_registry_policy,
      test_police_b_registry_name,
      1,
    ),
  }

  validate_evidence_registration(invalid_tx)
}

test reject_registration_treasury_donation() fail {
  let tx = valid_evidence_mint_transaction()

  let invalid_tx = Transaction { ..tx, treasury_donation: Some(1000000) }

  validate_evidence_registration(invalid_tx)
}

// Evidence spending test fixtures

const test_gad_examiner: VerificationKeyHash =
  #"abababababababababababababababababababababababababababab"

const test_transfer_event: ByteArray =
  #"7777777777777777777777777777777777777777777777777777777777777777"

const test_acceptance_event: ByteArray =
  #"8888888888888888888888888888888888888888888888888888888888888888"

const test_assignment_event: ByteArray =
  #"9999999999999999999999999999999999999999999999999999999999999999"

const test_report_event: ByteArray =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const test_report_commitment: ByteArray =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const test_return_event: ByteArray =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

const test_final_acceptance_event: ByteArray =
  #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"

const test_evidence_ref: OutputReference =
  OutputReference {
    transaction_id: #"1010101010101010101010101010101010101010101010101010101010101010",
    output_index: 0,
  }

const test_spending_funding_ref: OutputReference =
  OutputReference {
    transaction_id: #"2020202020202020202020202020202020202020202020202020202020202020",
    output_index: 0,
  }

const test_spending_registry_ref: OutputReference =
  OutputReference {
    transaction_id: #"3030303030303030303030303030303030303030303030303030303030303030",
    output_index: 0,
  }

// Version 1: Police A initiates a transfer to GAD.
fn test_pending_gad_datum() -> EvidenceDatum {
  EvidenceDatum {
    ..test_initial_evidence_datum(),
    pending_recipient: Some(test_gad_treasury),
    event_commitment: test_transfer_event,
    version: 1,
  }
}

// Version 2: GAD accepts the evidence.
fn test_gad_custody_datum() -> EvidenceDatum {
  EvidenceDatum {
    ..test_pending_gad_datum(),
    custodian: test_gad_treasury,
    pending_recipient: None,
    assigned_examiner: None,
    event_commitment: test_acceptance_event,
    version: 2,
  }
}

// Version 3: GAD appoints an examiner.
fn test_assigned_examiner_datum() -> EvidenceDatum {
  EvidenceDatum {
    ..test_gad_custody_datum(),
    assigned_examiner: Some(test_gad_examiner),
    event_commitment: test_assignment_event,
    version: 3,
  }
}

// Version 4: The examiner records the report.
fn test_reported_evidence_datum() -> EvidenceDatum {
  EvidenceDatum {
    ..test_assigned_examiner_datum(),
    report_commitment: Some(test_report_commitment),
    event_commitment: test_report_event,
    version: 4,
  }
}

// Version 5: GAD initiates transfer to Police B.
fn test_pending_police_b_datum() -> EvidenceDatum {
  EvidenceDatum {
    ..test_reported_evidence_datum(),
    pending_recipient: Some(test_police_b_treasury),
    event_commitment: test_return_event,
    version: 5,
  }
}

// Version 6: Police B accepts the evidence.
fn test_police_b_custody_datum() -> EvidenceDatum {
  EvidenceDatum {
    ..test_pending_police_b_datum(),
    custodian: test_police_b_treasury,
    pending_recipient: None,
    assigned_examiner: None,
    event_commitment: test_final_acceptance_event,
    version: 6,
  }
}

// the reusable spending transaction builder

fn test_evidence_spending_transaction(
  current_datum: EvidenceDatum,
  next_datum: EvidenceDatum,
  institution: Institution,
  supervisor: VerificationKeyHash,
  operational_signer: VerificationKeyHash,
) -> Transaction {
  // Construct the current evidence output.
  let current_output = Output {
    address: test_script_address(test_evidence_policy),
    value: assets.add(
      assets.from_lovelace(3000000),
      test_evidence_policy,
      current_datum.asset_name,
      1,
    ),
    datum: InlineDatum(current_datum),
    reference_script: None,
  }

  // Construct the consumed evidence input.
  let evidence_input = Input {
    output_reference: test_evidence_ref,
    output: current_output,
  }

  // Construct the acting institution's treasury input.
  let funding_input = test_treasury_input(
    institution.treasury,
    test_spending_funding_ref,
    10000000,
  )

  // Construct the authenticated supervisor registry reference.
  let registry_input = test_registry_input(
    institution,
    supervisor,
    test_spending_registry_ref,
  )

  // Preserve the NFT, script address and locked ADA.
  let continuing_output = Output {
    ..current_output,
    datum: InlineDatum(next_datum),
  }

  // Return remaining funds to the acting treasury.
  let treasury_change = Output {
    address: test_wallet_address(institution.treasury),
    value: assets.from_lovelace(9500000),
    datum: NoDatum,
    reference_script: None,
  }

  Transaction {
    ..transaction.placeholder,
    inputs: [evidence_input, funding_input],
    reference_inputs: [registry_input],
    outputs: [continuing_output, treasury_change],
    fee: 500000,
    mint: assets.zero,
    extra_signatories: [operational_signer, supervisor, institution.treasury],
  }
}

// the spending validation helper

fn validate_evidence_spending(
  current_datum: EvidenceDatum,
  action: EvidenceSpendAction,
  tx: Transaction,
) -> Bool {
  evidence.spend(
    test_institutions(),
    Some(current_datum),
    action,
    test_evidence_ref,
    tx,
  )
}

// Police A initiate transfer to GAD

test valid_transfer_initiation() {
  let current_datum = test_initial_evidence_datum()

  let next_datum = test_pending_gad_datum()

  let action = InitiateTransfer {
    officer: test_police_a_officer,
    recipient: test_gad_treasury,
    event_commitment: test_transfer_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_police_a(),
    test_police_a_supervisor,
    test_police_a_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// GAD acceptss evidence test

test valid_gad_transfer_acceptance() {
  let current_datum = test_pending_gad_datum()

  let next_datum = test_gad_custody_datum()

  let action = AcceptTransfer {
    officer: test_gad_officer,
    event_commitment: test_acceptance_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// GAD officer assigns a examiner test

test valid_examiner_assignment() {
  let current_datum = test_gad_custody_datum()

  let next_datum = test_assigned_examiner_datum()

  let action = AssignExaminer {
    officer: test_gad_officer,
    examiner: test_gad_examiner,
    event_commitment: test_assignment_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// Assigned examiner records a report test

test valid_examiner_report_recording() {
  let current_datum = test_assigned_examiner_datum()

  let next_datum = test_reported_evidence_datum()

  let action = RecordReport {
    examiner: test_gad_examiner,
    report_commitment: test_report_commitment,
    event_commitment: test_report_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_examiner,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// GAD transfers reported evidence to Police B test

test valid_gad_return_transfer_initiation() {
  let current_datum = test_reported_evidence_datum()

  let next_datum = test_pending_police_b_datum()

  let action = InitiateTransfer {
    officer: test_gad_officer,
    recipient: test_police_b_treasury,
    event_commitment: test_return_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// Police B accepts reported evidence

test valid_police_b_acceptance_after_report() {
  let current_datum = test_pending_police_b_datum()

  let next_datum = test_police_b_custody_datum()

  let action = AcceptTransfer {
    officer: test_police_b_officer,
    event_commitment: test_final_acceptance_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_police_b(),
    test_police_b_supervisor,
    test_police_b_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// Custody transfer security tests

fn test_initiate_transfer_action() -> EvidenceSpendAction {
  InitiateTransfer {
    officer: test_police_a_officer,
    recipient: test_gad_treasury,
    event_commitment: test_transfer_event,
  }
}

fn valid_transfer_initiation_transaction() -> Transaction {
  test_evidence_spending_transaction(
    test_initial_evidence_datum(),
    test_pending_gad_datum(),
    test_police_a(),
    test_police_a_supervisor,
    test_police_a_officer,
  )
}

fn validate_transfer_initiation(tx: Transaction) -> Bool {
  validate_evidence_spending(
    test_initial_evidence_datum(),
    test_initiate_transfer_action(),
    tx,
  )
}

fn test_accept_transfer_action() -> EvidenceSpendAction {
  AcceptTransfer {
    officer: test_gad_officer,
    event_commitment: test_acceptance_event,
  }
}

fn valid_transfer_acceptance_transaction() -> Transaction {
  test_evidence_spending_transaction(
    test_pending_gad_datum(),
    test_gad_custody_datum(),
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )
}

fn validate_transfer_acceptance(tx: Transaction) -> Bool {
  validate_evidence_spending(
    test_pending_gad_datum(),
    test_accept_transfer_action(),
    tx,
  )
}

// Replace only the continuing evidence datum.
fn spending_transaction_with_datum(
  tx: Transaction,
  datum: EvidenceDatum,
) -> Transaction {
  expect [continuing_output, treasury_change] = tx.outputs

  let updated_output = Output { ..continuing_output, datum: InlineDatum(datum) }

  Transaction { ..tx, outputs: [updated_output, treasury_change] }
}

// transfer initiation authorization test

test reject_initiation_missing_officer() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_police_a_supervisor, test_police_a_treasury],
  }

  validate_transfer_initiation(invalid_tx)
}

test reject_initiation_missing_supervisor() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_police_a_officer, test_police_a_treasury],
  }

  validate_transfer_initiation(invalid_tx)
}

test reject_initiation_missing_treasury() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_police_a_officer, test_police_a_supervisor],
  }

  validate_transfer_initiation(invalid_tx)
}

test reject_initiation_by_wrong_institution() fail {
  let tx = test_evidence_spending_transaction(
    test_initial_evidence_datum(),
    test_pending_gad_datum(),
    test_police_b(),
    test_police_b_supervisor,
    test_police_b_officer,
  )

  let action = InitiateTransfer {
    officer: test_police_b_officer,
    recipient: test_gad_treasury,
    event_commitment: test_transfer_event,
  }

  validate_evidence_spending(test_initial_evidence_datum(), action, tx)
}

// Transfer initiationvstate restriction

test reject_transfer_to_same_institution() fail {
  let current_datum = test_initial_evidence_datum()

  let action = InitiateTransfer {
    officer: test_police_a_officer,
    recipient: test_police_a_treasury,
    event_commitment: test_transfer_event,
  }

  let next_datum = EvidenceDatum {
    ..current_datum,
    pending_recipient: Some(test_police_a_treasury),
    event_commitment: test_transfer_event,
    version: 1,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_police_a(),
    test_police_a_supervisor,
    test_police_a_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_transfer_to_unknown_institution() fail {
  let current_datum = test_initial_evidence_datum()

  let action = InitiateTransfer {
    officer: test_police_a_officer,
    recipient: test_gad_examiner,
    event_commitment: test_transfer_event,
  }

  let next_datum = EvidenceDatum {
    ..current_datum,
    pending_recipient: Some(test_gad_examiner),
    event_commitment: test_transfer_event,
    version: 1,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_police_a(),
    test_police_a_supervisor,
    test_police_a_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_concurrent_transfer_initiation() fail {
  let current_datum = test_pending_gad_datum()

  let action = InitiateTransfer {
    officer: test_police_a_officer,
    recipient: test_police_b_treasury,
    event_commitment: test_return_event,
  }

  let next_datum = EvidenceDatum {
    ..current_datum,
    pending_recipient: Some(test_police_b_treasury),
    event_commitment: test_return_event,
    version: current_datum.version + 1,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_police_a(),
    test_police_a_supervisor,
    test_police_a_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_premature_custodian_change() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_pending_gad_datum(),
    custodian: test_gad_treasury,
    pending_recipient: None,
  }

  validate_transfer_initiation(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

// Transfer acceptance authorization tests

test reject_acceptance_missing_officer() fail {
  let tx = valid_transfer_acceptance_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_gad_supervisor, test_gad_treasury],
  }

  validate_transfer_acceptance(invalid_tx)
}

test reject_acceptance_missing_supervisor() fail {
  let tx = valid_transfer_acceptance_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_gad_officer, test_gad_treasury],
  }

  validate_transfer_acceptance(invalid_tx)
}

test reject_acceptance_missing_treasury() fail {
  let tx = valid_transfer_acceptance_transaction()

  let invalid_tx = Transaction {
    ..tx,
    extra_signatories: [test_gad_officer, test_gad_supervisor],
  }

  validate_transfer_acceptance(invalid_tx)
}

test reject_acceptance_by_unintended_recipient() fail {
  let current_datum = test_pending_gad_datum()

  let action = AcceptTransfer {
    officer: test_police_b_officer,
    event_commitment: test_acceptance_event,
  }

  let next_datum = EvidenceDatum {
    ..current_datum,
    custodian: test_police_b_treasury,
    pending_recipient: None,
    assigned_examiner: None,
    event_commitment: test_acceptance_event,
    version: 2,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_police_b(),
    test_police_b_supervisor,
    test_police_b_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// Transfer acceptance state restrictions

test reject_acceptance_without_pending_transfer() fail {
  let current_datum = test_initial_evidence_datum()

  let next_datum = EvidenceDatum {
    ..current_datum,
    custodian: test_gad_treasury,
    event_commitment: test_acceptance_event,
    version: 1,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, test_accept_transfer_action(), tx)
}

test reject_acceptance_without_custodian_update() fail {
  let tx = valid_transfer_acceptance_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_gad_custody_datum(),
    custodian: test_police_a_treasury,
  }

  validate_transfer_acceptance(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

test reject_acceptance_with_pending_recipient() fail {
  let tx = valid_transfer_acceptance_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_gad_custody_datum(),
    pending_recipient: Some(test_police_b_treasury),
  }

  validate_transfer_acceptance(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

test reject_acceptance_with_unauthorized_examiner() fail {
  let tx = valid_transfer_acceptance_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_gad_custody_datum(),
    assigned_examiner: Some(test_gad_examiner),
  }

  validate_transfer_acceptance(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

// Examiner assignment and report security tests

const test_second_examiner: VerificationKeyHash =
  #"cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"

fn test_assign_examiner_action() -> EvidenceSpendAction {
  AssignExaminer {
    officer: test_gad_officer,
    examiner: test_gad_examiner,
    event_commitment: test_assignment_event,
  }
}

fn valid_examiner_assignment_transaction() -> Transaction {
  test_evidence_spending_transaction(
    test_gad_custody_datum(),
    test_assigned_examiner_datum(),
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )
}

fn validate_examiner_assignment(tx: Transaction) -> Bool {
  validate_evidence_spending(
    test_gad_custody_datum(),
    test_assign_examiner_action(),
    tx,
  )
}

fn test_record_report_action() -> EvidenceSpendAction {
  RecordReport {
    examiner: test_gad_examiner,
    report_commitment: test_report_commitment,
    event_commitment: test_report_event,
  }
}

fn valid_report_recording_transaction() -> Transaction {
  test_evidence_spending_transaction(
    test_assigned_examiner_datum(),
    test_reported_evidence_datum(),
    test_gad(),
    test_gad_supervisor,
    test_gad_examiner,
  )
}

fn validate_report_recording(tx: Transaction) -> Bool {
  validate_evidence_spending(
    test_assigned_examiner_datum(),
    test_record_report_action(),
    tx,
  )
}

// Examiner assignment authorization test

test reject_assignment_missing_officer() fail {
  let tx = valid_examiner_assignment_transaction()

  validate_examiner_assignment(
    Transaction {
      ..tx,
      extra_signatories: [test_gad_supervisor, test_gad_treasury],
    },
  )
}

test reject_assignment_missing_supervisor() fail {
  let tx = valid_examiner_assignment_transaction()

  validate_examiner_assignment(
    Transaction {
      ..tx,
      extra_signatories: [test_gad_officer, test_gad_treasury],
    },
  )
}

test reject_assignment_missing_treasury() fail {
  let tx = valid_examiner_assignment_transaction()

  validate_examiner_assignment(
    Transaction {
      ..tx,
      extra_signatories: [test_gad_officer, test_gad_supervisor],
    },
  )
}

// Examiner role seperation test

fn validate_examiner_candidate(examiner: VerificationKeyHash) -> Bool {
  let current_datum = test_gad_custody_datum()

  let next_datum = EvidenceDatum {
    ..test_assigned_examiner_datum(),
    assigned_examiner: Some(examiner),
  }

  let action = AssignExaminer {
    officer: test_gad_officer,
    examiner,
    event_commitment: test_assignment_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_officer_as_assigned_examiner() fail {
  validate_examiner_candidate(test_gad_officer)
}

test reject_supervisor_as_assigned_examiner() fail {
  validate_examiner_candidate(test_gad_supervisor)
}

test reject_treasury_as_assigned_examiner() fail {
  validate_examiner_candidate(test_gad_treasury)
}

test reject_invalid_examiner_key_hash() fail {
  validate_examiner_candidate(#"abcd")
}

// Examnier assignment state restriction

test reject_examiner_assignment_by_police() fail {
  let current_datum = test_initial_evidence_datum()

  let next_datum = EvidenceDatum {
    ..current_datum,
    assigned_examiner: Some(test_gad_examiner),
    event_commitment: test_assignment_event,
    version: 1,
  }

  let action = AssignExaminer {
    officer: test_police_a_officer,
    examiner: test_gad_examiner,
    event_commitment: test_assignment_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_police_a(),
    test_police_a_supervisor,
    test_police_a_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_assignment_during_pending_transfer() fail {
  let current_datum = EvidenceDatum {
    ..test_gad_custody_datum(),
    pending_recipient: Some(test_police_b_treasury),
  }

  let next_datum = EvidenceDatum {
    ..current_datum,
    assigned_examiner: Some(test_gad_examiner),
    event_commitment: test_assignment_event,
    version: current_datum.version + 1,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, test_assign_examiner_action(), tx)
}

test reject_assignment_to_unapproved_examiner() fail {
  let tx = valid_examiner_assignment_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_assigned_examiner_datum(),
    assigned_examiner: Some(test_second_examiner),
  }

  validate_examiner_assignment(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

// Examiner reassignment test

test valid_examiner_reassignment() {
  let current_datum = test_assigned_examiner_datum()

  let next_datum = EvidenceDatum {
    ..current_datum,
    assigned_examiner: Some(test_second_examiner),
    event_commitment: test_return_event,
    version: current_datum.version + 1,
  }

  let action = AssignExaminer {
    officer: test_gad_officer,
    examiner: test_second_examiner,
    event_commitment: test_return_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_reassignment_to_same_examiner() fail {
  let current_datum = test_assigned_examiner_datum()

  let next_datum = EvidenceDatum {
    ..current_datum,
    event_commitment: test_return_event,
    version: current_datum.version + 1,
  }

  let action = AssignExaminer {
    officer: test_gad_officer,
    examiner: test_gad_examiner,
    event_commitment: test_return_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_reassignment_after_report() fail {
  let current_datum = test_reported_evidence_datum()

  let next_datum = EvidenceDatum {
    ..current_datum,
    assigned_examiner: Some(test_second_examiner),
    event_commitment: test_return_event,
    version: current_datum.version + 1,
  }

  let action = AssignExaminer {
    officer: test_gad_officer,
    examiner: test_second_examiner,
    event_commitment: test_return_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// Report recording authorization test

test reject_report_missing_examiner() fail {
  let tx = valid_report_recording_transaction()

  validate_report_recording(
    Transaction {
      ..tx,
      extra_signatories: [test_gad_supervisor, test_gad_treasury],
    },
  )
}

test reject_report_missing_supervisor() fail {
  let tx = valid_report_recording_transaction()

  validate_report_recording(
    Transaction {
      ..tx,
      extra_signatories: [test_gad_examiner, test_gad_treasury],
    },
  )
}

test reject_report_missing_treasury() fail {
  let tx = valid_report_recording_transaction()

  validate_report_recording(
    Transaction {
      ..tx,
      extra_signatories: [test_gad_examiner, test_gad_supervisor],
    },
  )
}

test reject_officer_signature_instead_of_examiner() fail {
  let tx = valid_report_recording_transaction()

  validate_report_recording(
    Transaction {
      ..tx,
      extra_signatories: [
        test_gad_officer, test_gad_supervisor, test_gad_treasury,
      ],
    },
  )
}

test reject_report_by_unassigned_examiner() fail {
  let current_datum = test_assigned_examiner_datum()

  let action = RecordReport {
    examiner: test_second_examiner,
    report_commitment: test_report_commitment,
    event_commitment: test_report_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    test_reported_evidence_datum(),
    test_gad(),
    test_gad_supervisor,
    test_second_examiner,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// Report state restriction test

test reject_report_without_examiner_assignment() fail {
  let current_datum = test_gad_custody_datum()

  let next_datum = EvidenceDatum {
    ..current_datum,
    report_commitment: Some(test_report_commitment),
    event_commitment: test_report_event,
    version: current_datum.version + 1,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_examiner,
  )

  validate_evidence_spending(current_datum, test_record_report_action(), tx)
}

test reject_report_during_pending_transfer() fail {
  let current_datum = EvidenceDatum {
    ..test_assigned_examiner_datum(),
    pending_recipient: Some(test_police_b_treasury),
  }

  let next_datum = EvidenceDatum {
    ..current_datum,
    report_commitment: Some(test_report_commitment),
    event_commitment: test_report_event,
    version: current_datum.version + 1,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_examiner,
  )

  validate_evidence_spending(current_datum, test_record_report_action(), tx)
}

test reject_report_overwriting() fail {
  let current_datum = test_reported_evidence_datum()

  let next_datum = EvidenceDatum {
    ..current_datum,
    report_commitment: Some(test_case_link_commitment),
    event_commitment: test_return_event,
    version: current_datum.version + 1,
  }

  let action = RecordReport {
    examiner: test_gad_examiner,
    report_commitment: test_case_link_commitment,
    event_commitment: test_return_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_examiner,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_invalid_report_commitment() fail {
  let current_datum = test_assigned_examiner_datum()

  let next_datum = EvidenceDatum {
    ..test_reported_evidence_datum(),
    report_commitment: Some(#"abcd"),
  }

  let action = RecordReport {
    examiner: test_gad_examiner,
    report_commitment: #"abcd",
    event_commitment: test_report_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_examiner,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_unauthorized_report_commitment() fail {
  let tx = valid_report_recording_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_reported_evidence_datum(),
    report_commitment: Some(test_case_link_commitment),
  }

  validate_report_recording(spending_transaction_with_datum(tx, invalid_datum))
}

// Reject previous examiner after reassignment

test reject_report_by_previous_examiner() fail {
  let current_datum = EvidenceDatum {
    ..test_assigned_examiner_datum(),
    assigned_examiner: Some(test_second_examiner),
    event_commitment: test_return_event,
    version: 4,
  }

  let next_datum = EvidenceDatum {
    ..current_datum,
    report_commitment: Some(test_report_commitment),
    event_commitment: test_report_event,
    version: 5,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_examiner,
  )

  validate_evidence_spending(current_datum, test_record_report_action(), tx)
}

test valid_report_by_reassigned_examiner() {
  let current_datum = EvidenceDatum {
    ..test_assigned_examiner_datum(),
    assigned_examiner: Some(test_second_examiner),
    event_commitment: test_return_event,
    version: 4,
  }

  let next_datum = EvidenceDatum {
    ..current_datum,
    report_commitment: Some(test_report_commitment),
    event_commitment: test_report_event,
    version: 5,
  }

  let action = RecordReport {
    examiner: test_second_examiner,
    report_commitment: test_report_commitment,
    event_commitment: test_report_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    next_datum,
    test_gad(),
    test_gad_supervisor,
    test_second_examiner,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// Common spending security tests

test reject_spending_missing_evidence_input() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [_, funding_input] = tx.inputs

  validate_transfer_initiation(Transaction { ..tx, inputs: [funding_input] })
}

test reject_spending_input_without_nft() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [evidence_input, funding_input] = tx.inputs

  let invalid_output = Output {
    ..evidence_input.output,
    value: assets.from_lovelace(3000000),
  }

  let invalid_input = Input { ..evidence_input, output: invalid_output }

  validate_transfer_initiation(
    Transaction { ..tx, inputs: [invalid_input, funding_input] },
  )
}

test reject_spending_missing_input_datum() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [evidence_input, funding_input] = tx.inputs

  let invalid_output = Output { ..evidence_input.output, datum: NoDatum }

  let invalid_input = Input { ..evidence_input, output: invalid_output }

  validate_transfer_initiation(
    Transaction { ..tx, inputs: [invalid_input, funding_input] },
  )
}

test reject_spending_input_datum_mismatch() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_initial_evidence_datum(),
    version: 10,
  }

  validate_evidence_spending(invalid_datum, test_initiate_transfer_action(), tx)
}

test reject_spending_missing_continuing_nft() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [continuing_output, treasury_change] = tx.outputs

  let invalid_output = Output {
    ..continuing_output,
    value: assets.from_lovelace(3000000),
  }

  validate_transfer_initiation(
    Transaction { ..tx, outputs: [invalid_output, treasury_change] },
  )
}

test reject_spending_nft_sent_to_wallet() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [continuing_output, treasury_change] = tx.outputs

  let invalid_output = Output {
    ..continuing_output,
    address: test_wallet_address(test_police_a_treasury),
  }

  validate_transfer_initiation(
    Transaction { ..tx, outputs: [invalid_output, treasury_change] },
  )
}

test reject_spending_wrong_script_address() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [continuing_output, treasury_change] = tx.outputs

  let invalid_output = Output {
    ..continuing_output,
    address: test_script_address(test_police_a_registry_policy),
  }

  validate_transfer_initiation(
    Transaction { ..tx, outputs: [invalid_output, treasury_change] },
  )
}

test reject_spending_extra_output_assets() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [continuing_output, treasury_change] = tx.outputs

  let invalid_output = Output {
    ..continuing_output,
    value: assets.add(
      continuing_output.value,
      test_police_b_registry_policy,
      test_police_b_registry_name,
      1,
    ),
  }

  validate_transfer_initiation(
    Transaction { ..tx, outputs: [invalid_output, treasury_change] },
  )
}

test reject_spending_evidence_nft_burning() fail {
  let tx = valid_transfer_initiation_transaction()

  let datum = test_initial_evidence_datum()

  validate_transfer_initiation(
    Transaction {
      ..tx,
      mint: assets.from_asset(test_evidence_policy, datum.asset_name, -1),
    },
  )
}

test reject_spending_unrelated_minting() fail {
  let tx = valid_transfer_initiation_transaction()

  validate_transfer_initiation(
    Transaction {
      ..tx,
      mint: assets.from_asset(
        test_police_b_registry_policy,
        test_police_b_registry_name,
        1,
      ),
    },
  )
}

// Locked ADA preservation

test reject_spending_reduced_locked_ada() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [continuing_output, treasury_change] = tx.outputs

  let datum = test_initial_evidence_datum()

  let invalid_output = Output {
    ..continuing_output,
    value: assets.add(
      assets.from_lovelace(2000000),
      test_evidence_policy,
      datum.asset_name,
      1,
    ),
  }

  let updated_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(10500000),
  }

  validate_transfer_initiation(
    Transaction { ..tx, outputs: [invalid_output, updated_change] },
  )
}

test accept_spending_increased_locked_ada() {
  let tx = valid_transfer_initiation_transaction()

  expect [continuing_output, treasury_change] = tx.outputs

  let datum = test_initial_evidence_datum()

  let updated_output = Output {
    ..continuing_output,
    value: assets.add(
      assets.from_lovelace(4000000),
      test_evidence_policy,
      datum.asset_name,
      1,
    ),
  }

  let updated_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(8500000),
  }

  validate_transfer_initiation(
    Transaction { ..tx, outputs: [updated_output, updated_change] },
  )
}

// evidence datum tampering

test reject_spending_modified_asset_name() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_pending_gad_datum(),
    asset_name: test_case_link_commitment,
  }

  validate_transfer_initiation(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

test reject_spending_modified_case_link() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_pending_gad_datum(),
    case_link_commitment: test_report_commitment,
  }

  validate_transfer_initiation(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

test reject_spending_modified_evidence_commitment() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_datum = EvidenceDatum {
    ..test_pending_gad_datum(),
    evidence_commitment: test_report_commitment,
  }

  validate_transfer_initiation(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

test reject_spending_missing_output_datum() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [continuing_output, treasury_change] = tx.outputs

  let invalid_output = Output { ..continuing_output, datum: NoDatum }

  validate_transfer_initiation(
    Transaction { ..tx, outputs: [invalid_output, treasury_change] },
  )
}

test reject_transfer_removing_existing_report() fail {
  let current_datum = test_reported_evidence_datum()

  let invalid_datum = EvidenceDatum {
    ..test_pending_police_b_datum(),
    report_commitment: None,
  }

  let action = InitiateTransfer {
    officer: test_gad_officer,
    recipient: test_police_b_treasury,
    event_commitment: test_return_event,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    invalid_datum,
    test_gad(),
    test_gad_supervisor,
    test_gad_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// version and event ommitment manipulation

test reject_spending_unchanged_version() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_datum = EvidenceDatum { ..test_pending_gad_datum(), version: 0 }

  validate_transfer_initiation(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

test reject_spending_skipped_version() fail {
  let tx = valid_transfer_initiation_transaction()

  let invalid_datum = EvidenceDatum { ..test_pending_gad_datum(), version: 2 }

  validate_transfer_initiation(
    spending_transaction_with_datum(tx, invalid_datum),
  )
}

test reject_spending_reused_event_commitment() fail {
  let current_datum = test_initial_evidence_datum()

  let invalid_datum = EvidenceDatum {
    ..test_pending_gad_datum(),
    event_commitment: current_datum.event_commitment,
  }

  let action = InitiateTransfer {
    officer: test_police_a_officer,
    recipient: test_gad_treasury,
    event_commitment: current_datum.event_commitment,
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    invalid_datum,
    test_police_a(),
    test_police_a_supervisor,
    test_police_a_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

test reject_spending_invalid_event_commitment() fail {
  let current_datum = test_initial_evidence_datum()

  let invalid_datum = EvidenceDatum {
    ..test_pending_gad_datum(),
    event_commitment: #"abcd",
  }

  let action = InitiateTransfer {
    officer: test_police_a_officer,
    recipient: test_gad_treasury,
    event_commitment: #"abcd",
  }

  let tx = test_evidence_spending_transaction(
    current_datum,
    invalid_datum,
    test_police_a(),
    test_police_a_supervisor,
    test_police_a_officer,
  )

  validate_evidence_spending(current_datum, action, tx)
}

// Treasury funding and related operations

test reject_spending_missing_treasury_input() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [evidence_input, _] = tx.inputs

  validate_transfer_initiation(Transaction { ..tx, inputs: [evidence_input] })
}

test reject_spending_wrong_treasury_funding() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [evidence_input, _] = tx.inputs

  let invalid_funding = test_treasury_input(
    test_police_b_treasury,
    test_spending_funding_ref,
    10000000,
  )

  validate_transfer_initiation(
    Transaction { ..tx, inputs: [evidence_input, invalid_funding] },
  )
}

test reject_spending_unauthorized_change() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [continuing_output, treasury_change] = tx.outputs

  let invalid_change = Output {
    ..treasury_change,
    address: test_wallet_address(test_police_a_officer),
  }

  validate_transfer_initiation(
    Transaction { ..tx, outputs: [continuing_output, invalid_change] },
  )
}

test reject_spending_multiple_evidence_inputs() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [evidence_input, funding_input] = tx.inputs

  let additional_ref = OutputReference { ..test_evidence_ref, output_index: 1 }

  let additional_input = Input {
    ..evidence_input,
    output_reference: additional_ref,
  }

  validate_transfer_initiation(
    Transaction {
      ..tx,
      inputs: [evidence_input, funding_input, additional_input],
    },
  )
}

test reject_spending_treasury_donation() fail {
  let tx = valid_transfer_initiation_transaction()

  validate_transfer_initiation(
    Transaction { ..tx, treasury_donation: Some(1000000) },
  )
}

// Supervisor authemtication

test reject_spending_missing_registry_reference() fail {
  let tx = valid_transfer_initiation_transaction()

  validate_transfer_initiation(Transaction { ..tx, reference_inputs: [] })
}

test accept_spending_with_replaced_supervisor() {
  let tx = valid_transfer_initiation_transaction()

  expect [registry_input] = tx.reference_inputs

  let updated_registry_datum = SupervisorRegistryDatum {
    supervisor: test_second_examiner,
    version: 1,
  }

  let updated_registry_output = Output {
    ..registry_input.output,
    datum: InlineDatum(updated_registry_datum),
  }

  let updated_registry_input = Input {
    ..registry_input,
    output: updated_registry_output,
  }

  validate_transfer_initiation(
    Transaction {
      ..tx,
      reference_inputs: [updated_registry_input],
      extra_signatories: [
        test_police_a_officer, test_second_examiner, test_police_a_treasury,
      ],
    },
  )
}

test reject_spending_with_previous_supervisor() fail {
  let tx = valid_transfer_initiation_transaction()

  expect [registry_input] = tx.reference_inputs

  let updated_registry_datum = SupervisorRegistryDatum {
    supervisor: test_second_examiner,
    version: 1,
  }

  let updated_registry_output = Output {
    ..registry_input.output,
    datum: InlineDatum(updated_registry_datum),
  }

  let updated_registry_input = Input {
    ..registry_input,
    output: updated_registry_output,
  }

  validate_transfer_initiation(
    Transaction { ..tx, reference_inputs: [updated_registry_input] },
  )
}
