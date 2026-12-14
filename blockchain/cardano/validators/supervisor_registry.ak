use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/primitive/bytearray
use cardano/address.{Address, Inline, Script, VerificationKey}
use cardano/assets.{PolicyId}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use evitrace/assets as evitrace_assets
use evitrace/types.{
  InitializeRegistry, RegistryMintAction, RegistrySpendAction,
  SupervisorRegistryDatum, UpdateSupervisor,
}

// Independent institutional supercisor registry
validator supervisor_registry(
  administrator: VerificationKeyHash,
  treasury: VerificationKeyHash,
  seed: OutputReference,
) {
  // Initialize the institutional registry NFT
  mint(
    _redeemer: RegistryMintAction,
    policy_id: PolicyId,
    transaction: Transaction,
  ) {
    // Administrator and Treasury must be independent
    expect administrator != treasury

    // Require institutional administrator authorization
    expect list.has(transaction.extra_signatories, administrator)

    // Require institutional treasury authorization
    expect list.has(transaction.extra_signatories, treasury)

    // Locate the designated seed among consumed inputs
    expect Some(seed_input) = list.find(
      transaction.inputs,
      fn(input) { input.output_reference == seed },
    )

    // Ensure the seed belongs to the institutional Treasury
    expect
      seed_input.output.address.payment_credential == VerificationKey(treasury)

    // Require all consumed funding inputs to belong to the treasury
    expect
      list.all(
        transaction.inputs,
        fn(input) {
          input.output.address.payment_credential == VerificationKey(treasury)
        },
      )

    // Derive the permanent registry NFT asset name
    let asset_name = evitrace_assets.derive_asset_name(seed)

    // Get all assets minted under this registry policy
    let minted_tokens = assets.tokens(transaction.mint, policy_id)

    // Construct the expected mint value
    let expected_tokens = assets.tokens(
      assets.from_asset(policy_id, asset_name, 1),
      policy_id,
    )

    // Allow exactly one registry NFT and no additional
    // tokens under this policy
    expect minted_tokens == expected_tokens

    // Allow only the designed registry NFT to be minted
    expect transaction.mint == assets.from_asset(policy_id, asset_name, 1)

    // Find outputs containing genuine Registry NFT
    let registry_outputs = list.filter(
      transaction.outputs,
      fn(output) {
        assets.quantity_of(output.value, policy_id, asset_name) == 1
      },
    )

    // Exactly one registry outputs must exist
    expect [registry_output] = registry_outputs

    // Lock the NFT at the registry's own scripts address
    expect registry_output.address.payment_credential == Script(policy_id)

    // Use the canonical address without a stake credential
    expect registry_output.address.stake_credential == None

    // Registry all non-registry outputs to the institutional treasury
    expect
      list.all(
        transaction.outputs,
        fn(output) {
          or {
            output == registry_output,
            output.address.payment_credential == VerificationKey(treasury),
          }
        },
      )

    // Prevent alternative funding sources and unrelated operations
    expect transaction.withdrawals == []
    expect transaction.certificates == []
    expect transaction.proposal_procedures == []
    expect transaction.votes == []
    expect transaction.treasury_donation == None

    // Allow only the Registry NFT and ADA in this output
    expect
      registry_output.value == assets.add(
        assets.from_lovelace(assets.lovelace_of(registry_output.value)),
        policy_id,
        asset_name,
        1,
      )

    // Require an inline registry Datum
    expect InlineDatum(raw_datum) = registry_output.datum

    // Decode the Datum into the expected registry type
    expect registry_datum: SupervisorRegistryDatum = raw_datum

    // Validate the initial registry state
    and {
      registry_datum.version == 0,
      bytearray.length(registry_datum.supervisor) == 28,
      registry_datum.supervisor != administrator,
      registry_datum.supervisor != treasury,
    }
  }

  // Update the currently authorized supervisor
  spend(
    datum: Option<SupervisorRegistryDatum>,
    redeemer: RegistrySpendAction,
    own_ref: OutputReference,
    transaction: Transaction,
  ) {
    // Require independent administrator and treasury authorization
    expect administrator != treasury
    expect list.has(transaction.extra_signatories, administrator)
    expect list.has(transaction.extra_signatories, treasury)

    // Resolve the current registry input
    expect Some(registry_input) = list.find(
      transaction.inputs,
      fn(input) { input.output_reference == own_ref },
    )

    // Identify the registry's own script hash
    expect Script(policy_id) = registry_input.output.address.payment_credential

    expect registry_input.output.address.stake_credential == None

    // Verify the genuine registry NFT
    let asset_name = evitrace_assets.derive_asset_name(seed)

    let registry_value = registry_input.output.value

    expect
      registry_value == assets.add(
        assets.from_lovelace(assets.lovelace_of(registry_value)),
        policy_id,
        asset_name,
        1,
      )

    // Validate the current inline datum
    expect Some(current_datum) = datum

    expect InlineDatum(raw_datum) = registry_input.output.datum

    expect input_datum: SupervisorRegistryDatum = raw_datum

    expect current_datum == input_datum

    expect current_datum.version >= 0

    expect bytearray.length(current_datum.supervisor) == 28

    expect current_datum.supervisor != administrator
    expect current_datum.supervisor != treasury

    // Validate the requested supervisor replacement
    let UpdateSupervisor { new_supervisor } = redeemer

    expect bytearray.length(new_supervisor) == 28

    expect new_supervisor != administrator
    expect new_supervisor != treasury
    expect new_supervisor != current_datum.supervisor

    //  Allow only the current registry input and treasury funding inputs
    expect
      list.all(
        transaction.inputs,
        fn(input) {
          or {
            input.output_reference == own_ref,
            input.output.address.payment_credential == VerificationKey(treasury),
          }
        },
      )

    // Prevent minting, burning and unrelated transaction operation
    expect transaction.mint == assets.zero
    expect transaction.withdrawals == []
    expect transaction.certificates == []
    expect transaction.proposal_procedures == []
    expect transaction.votes == []
    expect transaction.treasury_donation == None

    // Find the continuing output containing the genuine registry NFT
    let registry_outputs = list.filter(
      transaction.outputs,
      fn(output) {
        assets.quantity_of(output.value, policy_id, asset_name) == 1
      },
    )
    expect [continuing_output] = registry_outputs

    // Preserve the canonical registry script address
    expect continuing_output.address == registry_input.output.address

    // Preserve the registry NFT and prevent additional native assets
    let continuing_value = continuing_output.value

    let continuing_lovelace = assets.lovelace_of(continuing_value)

    expect
      continuing_value == assets.add(
        assets.from_lovelace(continuing_lovelace),
        policy_id,
        asset_name,
        1,
      )

    // Prevent registry ADA from being used to pay transaction fees
    expect continuing_lovelace >= assets.lovelace_of(registry_value)

    // Require all remaining output to return to the treasury
    expect
      list.all(
        transaction.outputs,
        fn(output) {
          or {
            output == continuing_output,
            output.address.payment_credential == VerificationKey(treasury),
          }
        },
      )

    // Decode the new registry datum
    expect InlineDatum(new_raw_datum) = continuing_output.datum

    expect new_datum: SupervisorRegistryDatum = new_raw_datum

    // Construct the only permitted next registry state
    let expected_datum = SupervisorRegistryDatum {
      supervisor: new_supervisor,
      version: current_datum.version + 1,
    }

    // Accept only the exact authorized state transition
    new_datum == expected_datum
  }

  // Reject all unsupported transaction purposes
  else(_) {
    fail
  }
}

// Supervisor Registry Tests

// Dummy institutional administrator key hash
const test_administrator: VerificationKeyHash =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

// Dummy institutional treasury key hash
const test_treasury: VerificationKeyHash =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

// Dummy supervisor key hash
const test_supervisor: VerificationKeyHash =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

// Dummy registry policy ID
const test_policy_id: PolicyId =
  #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddd"

// One time registry seed reference
const test_seed: OutputReference =
  OutputReference {
    transaction_id: #"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
    output_index: 0,
  }

const test_new_supervisor: VerificationKeyHash =
  #"ffffffffffffffffffffffffffffffffffffffffffffffffffffffff"

const test_registry_ref: OutputReference =
  OutputReference {
    transaction_id: #"1111111111111111111111111111111111111111111111111111111111111111",
    output_index: 0,
  }

const test_funding_ref: OutputReference =
  OutputReference {
    transaction_id: #"2222222222222222222222222222222222222222222222222222222222222222",
    output_index: 0,
  }

// Construct a valid registry initialization transaction
fn valid_registry_mint_transaction() -> Transaction {
  let asset_name = evitrace_assets.derive_asset_name(test_seed)

  // Institutional treasury address
  let treasury_address = Address {
    payment_credential: VerificationKey(test_treasury),
    stake_credential: None,
  }

  // Registry script address
  let registry_address = Address {
    payment_credential: Script(test_policy_id),
    stake_credential: None,
  }

  // Treasury-owned seed input
  let seed_input = Input {
    output_reference: test_seed,
    output: Output {
      address: treasury_address,
      value: assets.from_lovelace(10000000),
      datum: NoDatum,
      reference_script: None,
    },
  }

  //Initial supervisor registry Datum
  let initial_datum = SupervisorRegistryDatum {
    supervisor: test_supervisor,
    version: 0,
  }

  // Registry NFT output
  let registry_output = Output {
    address: registry_address,
    value: assets.add(
      assets.from_lovelace(2000000),
      test_policy_id,
      asset_name,
      1,
    ),
    datum: InlineDatum(initial_datum),
    reference_script: None,
  }

  // Return remaining ADA to the Treasury
  let treasury_change = Output {
    address: treasury_address,
    value: assets.from_lovelace(7800000),
    datum: NoDatum,
    reference_script: None,
  }

  // Construct the tansaction using the stdlib placeholder
  Transaction {
    ..transaction.placeholder,
    inputs: [seed_input],
    outputs: [registry_output, treasury_change],
    fee: 200000,
    mint: assets.from_asset(test_policy_id, asset_name, 1),
    extra_signatories: [test_administrator, test_treasury],
  }
}

fn valid_registry_spend_transaction() -> Transaction {
  let mint_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = mint_tx.outputs

  expect [seed_input] = mint_tx.inputs

  // Create the current registry input.
  let registry_input = Input {
    output_reference: test_registry_ref,
    output: registry_output,
  }

  // Create a separate treasury funding input.
  let funding_input = Input {
    output_reference: test_funding_ref,
    output: seed_input.output,
  }

  // Construct the updated registry datum.
  let updated_datum = SupervisorRegistryDatum {
    supervisor: test_new_supervisor,
    version: 1,
  }

  // Preserve the registry NFT, address and locked ADA.
  let continuing_output = Output {
    ..registry_output,
    datum: InlineDatum(updated_datum),
  }

  // Return the remaining treasury funds.
  let updated_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(9800000),
  }

  Transaction {
    ..transaction.placeholder,
    inputs: [registry_input, funding_input],
    outputs: [continuing_output, updated_change],
    fee: 200000,
    mint: assets.zero,
    extra_signatories: [test_administrator, test_treasury],
  }
}

// Test 01: Valid registry initialization must succeed
test valid_registry_initialization() {
  let tx = valid_registry_mint_transaction()

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    tx,
  )
}

// Test 02: Reject initialization without administrator approval
test reject_missing_administrator_signature() fail {
  let valid_tx = valid_registry_mint_transaction()

  let invalid_tx = Transaction {
    ..valid_tx,
    extra_signatories: [test_treasury],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 03: Reject initialization without treasury approval
test reject_missing_treasury_signature() fail {
  let valid_tx = valid_registry_mint_transaction()

  let invalid_tx = Transaction {
    ..valid_tx,
    extra_signatories: [test_administrator],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 04: Reject initialization without either signature
test reject_missing_both_signature() fail {
  let valid_tx = valid_registry_mint_transaction()

  let invalid_tx = Transaction { ..valid_tx, extra_signatories: [] }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 05: Reject identical administrator and treasury keys
test reject_same_administrator_and_treasury() fail {
  let tx = valid_registry_mint_transaction()

  supervisor_registry.mint(
    test_treasury,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    tx,
  )
}

// Test 06: Reject initialization without the designated seed
test reject_missing_seed_input() fail {
  let valid_tx = valid_registry_mint_transaction()

  let invalid_tx = Transaction { ..valid_tx, inputs: [] }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 07: Reject a seed provided only as a reference input
test reject_seed_as_reference_input() fail {
  let valid_tx = valid_registry_mint_transaction()

  let invalid_tx = Transaction {
    ..valid_tx,
    inputs: [],
    reference_inputs: valid_tx.inputs,
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 08: Reject a seed owned by an authorized wallet
test reject_incorrect_seed_owner() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [seed_input] = valid_tx.inputs

  let unauthorized_address = Address {
    payment_credential: VerificationKey(test_supervisor),
    stake_credential: None,
  }

  let modified_output = Output {
    ..seed_input.output,
    address: unauthorized_address,
  }

  let modified_input = Input { ..seed_input, output: modified_output }

  let invalid_tx = Transaction { ..valid_tx, inputs: [modified_input] }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 09: Reject minting more than one registry NFT
test reject_multiple_registry_nfts() fail {
  let valid_tx = valid_registry_mint_transaction()

  let asset_name = evitrace_assets.derive_asset_name(test_seed)

  let invalid_tx = Transaction {
    ..valid_tx,
    mint: assets.from_asset(test_policy_id, asset_name, 2),
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 10: Reject an incorrect registry asset name
test reject_incorrect_asset_name() fail {
  let valid_tx = valid_registry_mint_transaction()

  let invalid_tx = Transaction {
    ..valid_tx,
    mint: assets.from_asset(test_policy_id, #"ffff", 1),
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 11: Reject additional tokens under the reegistry policy
test reject_additional_minted_tokens() fail {
  let valid_tx = valid_registry_mint_transaction()

  let modified_mint = assets.add(valid_tx.mint, test_policy_id, #"ffff", 5)

  let invalid_tx = Transaction { ..valid_tx, mint: modified_mint }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 12: Reject burning the registry NFT
test reject_registry_nfts_burning() fail {
  let valid_tx = valid_registry_mint_transaction()

  let asset_name = evitrace_assets.derive_asset_name(test_seed)

  let invalid_tx = Transaction {
    ..valid_tx,
    mint: assets.from_asset(test_policy_id, asset_name, -1),
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 13: Reject a missing registry NFT output
test reject_missing_registry_output() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [_, treasury_change] = valid_tx.outputs

  let invalid_tx = Transaction { ..valid_tx, outputs: [treasury_change] }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 14: Reject a registry NFT sent to an ordinary wallet
test reject_registry_nft_sent_to_wallet() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let modified_output = Output {
    ..registry_output,
    address: treasury_change.address,
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 15: Reject a registry NFT sent to an incorrect script
test reject_incorrect_registry_script() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let incorrect_address = Address {
    payment_credential: Script(test_supervisor),
    stake_credential: None,
  }

  let modified_output = Output { ..registry_output, address: incorrect_address }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 16: Reject additional assets in the registry output
test reject_additional_registry_output_assets() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let modified_value = assets.add(
    registry_output.value,
    test_supervisor,
    #"ffff",
    5,
  )

  let modified_output = Output { ..registry_output, value: modified_value }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 17: Reject a registry output without an inline datum
test reject_missing_inline_datum() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let modified_output = Output { ..registry_output, datum: NoDatum }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 18: Reject an incorrect initial registry version
test reject_incorrect_initial_version() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let invalid_datum = SupervisorRegistryDatum {
    supervisor: test_supervisor,
    version: 1,
  }

  let modified_output = Output {
    ..registry_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 19: Reject an invalid supervisor key hash length
test reject_invalid_supervisor_key_hash() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let invalid_datum = SupervisorRegistryDatum {
    supervisor: #"ffff",
    version: 0,
  }

  let modified_output = Output {
    ..registry_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 20: Reject identical supervisor and administrator keys
test reject_same_supervisor_and_adminstrator() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let invalid_datum = SupervisorRegistryDatum {
    supervisor: test_administrator,
    version: 0,
  }

  let modified_output = Output {
    ..registry_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 21: Reject identical supervisor and treasury keys
test reject_same_supervisor_and_treasury() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let invalid_datum = SupervisorRegistryDatum {
    supervisor: test_treasury,
    version: 0,
  }

  let modified_output = Output {
    ..registry_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 22: Reject an unexpected registry stake credential
test reject_registry_stake_credential() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let modified_address = Address {
    ..registry_output.address,
    stake_credential: Some(Inline(VerificationKey(test_supervisor))),
  }

  let modified_output = Output { ..registry_output, address: modified_address }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 23: Reject a malformed registry inline datum
test reject_malformed_registry_datum() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let invalid_datum: Data = 42

  let modified_output = Output {
    ..registry_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 24: Reject a negative initial registry version
test reject_negative_initial_version() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let invalid_datum = SupervisorRegistryDatum {
    supervisor: test_supervisor,
    version: -1,
  }

  let modified_output = Output {
    ..registry_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 25: Reject multiple outputs containing the registry NFT
test reject_multiple_registry_outputs() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [registry_output, registry_output, treasury_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 26: Accept multiple treasury-owned funding inputs.
test accept_multiple_treasury_inputs() {
  let valid_tx = valid_registry_mint_transaction()

  expect [seed_input] = valid_tx.inputs

  expect [registry_output, treasury_change] = valid_tx.outputs

  let additional_ref = OutputReference { ..test_seed, output_index: 1 }

  let additional_output = Output {
    ..seed_input.output,
    value: assets.from_lovelace(5000000),
  }

  let additional_input = Input {
    output_reference: additional_ref,
    output: additional_output,
  }

  let modified_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(12800000),
  }

  let modified_tx = Transaction {
    ..valid_tx,
    inputs: [seed_input, additional_input],
    outputs: [registry_output, modified_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    modified_tx,
  )
}

// Test 27: Reject a non-treasury funding input.
test reject_non_treasury_funding_input() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [seed_input] = valid_tx.inputs

  expect [registry_output, treasury_change] = valid_tx.outputs

  let additional_ref = OutputReference { ..test_seed, output_index: 1 }

  let unauthorized_address = Address {
    payment_credential: VerificationKey(test_supervisor),
    stake_credential: None,
  }

  let additional_output = Output {
    ..seed_input.output,
    address: unauthorized_address,
    value: assets.from_lovelace(5000000),
  }

  let additional_input = Input {
    output_reference: additional_ref,
    output: additional_output,
  }

  let modified_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(12800000),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    inputs: [seed_input, additional_input],
    outputs: [registry_output, modified_change],
    extra_signatories: [test_administrator, test_treasury, test_supervisor],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 28: Reject treasury change sent to another wallet.
test reject_unauthorized_change_recipient() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let unauthorized_address = Address {
    payment_credential: VerificationKey(test_supervisor),
    stake_credential: None,
  }

  let modified_change = Output {
    ..treasury_change,
    address: unauthorized_address,
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [registry_output, modified_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 29: Reject staking reward withdrawals.
test reject_staking_reward_withdrawal() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let modified_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(8800000),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    withdrawals: [Pair(VerificationKey(test_treasury), 1000000)],
    outputs: [registry_output, modified_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 30: Reject minting under an unrelated policy.
test reject_unrelated_policy_minting() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let modified_mint = assets.add(valid_tx.mint, test_supervisor, #"ffff", 1)

  let modified_change_value = assets.add(
    treasury_change.value,
    test_supervisor,
    #"ffff",
    1,
  )

  let modified_change = Output {
    ..treasury_change,
    value: modified_change_value,
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    mint: modified_mint,
    outputs: [registry_output, modified_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 31: Reject unrelated network treasury donations.
test reject_network_treasury_donation() fail {
  let valid_tx = valid_registry_mint_transaction()

  expect [registry_output, treasury_change] = valid_tx.outputs

  let modified_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(6800000),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    treasury_donation: Some(1000000),
    outputs: [registry_output, modified_change],
  }

  supervisor_registry.mint(
    test_administrator,
    test_treasury,
    test_seed,
    InitializeRegistry,
    test_policy_id,
    invalid_tx,
  )
}

// Test 32: Accept an authorized supervisor replacement.
test valid_supervisor_replacement() {
  let tx = valid_registry_spend_transaction()

  let current_datum = SupervisorRegistryDatum {
    supervisor: test_supervisor,
    version: 0,
  }

  let action = UpdateSupervisor { new_supervisor: test_new_supervisor }

  supervisor_registry.spend(
    test_administrator,
    test_treasury,
    test_seed,
    Some(current_datum),
    action,
    test_registry_ref,
    tx,
  )
}

fn validate_supervisor_replacement(
  tx: Transaction,
  new_supervisor: VerificationKeyHash,
) -> Bool {
  let current_datum = SupervisorRegistryDatum {
    supervisor: test_supervisor,
    version: 0,
  }

  let action = UpdateSupervisor { new_supervisor }

  supervisor_registry.spend(
    test_administrator,
    test_treasury,
    test_seed,
    Some(current_datum),
    action,
    test_registry_ref,
    tx,
  )
}

// Test 33: Reject replacement without administrator approval.
test reject_replacement_missing_administrator() fail {
  let valid_tx = valid_registry_spend_transaction()

  let invalid_tx = Transaction {
    ..valid_tx,
    extra_signatories: [test_treasury],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 34: Reject replacement without treasury approval.
test reject_replacement_missing_treasury() fail {
  let valid_tx = valid_registry_spend_transaction()

  let invalid_tx = Transaction {
    ..valid_tx,
    extra_signatories: [test_administrator],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 35: Reject replacement without both required approvals.
test reject_replacement_missing_both_signatures() fail {
  let valid_tx = valid_registry_spend_transaction()

  let invalid_tx = Transaction { ..valid_tx, extra_signatories: [] }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 36: Reject replacement authorized only by the supervisor.
test reject_supervisor_self_authorized_replacement() fail {
  let valid_tx = valid_registry_spend_transaction()

  let invalid_tx = Transaction {
    ..valid_tx,
    extra_signatories: [test_supervisor],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 37: Reject a missing current registry input.
test reject_missing_current_registry_input() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [_, funding_input] = valid_tx.inputs

  let invalid_tx = Transaction { ..valid_tx, inputs: [funding_input] }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 38: Reject a registry input without the genuine NFT.
test reject_registry_input_without_nft() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [registry_input, funding_input] = valid_tx.inputs

  let modified_output = Output {
    ..registry_input.output,
    value: assets.from_lovelace(2000000),
  }

  let modified_input = Input { ..registry_input, output: modified_output }

  let invalid_tx = Transaction {
    ..valid_tx,
    inputs: [modified_input, funding_input],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 39: Reject a mismatch in the current registry datum.
test reject_current_registry_datum_mismatch() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [registry_input, funding_input] = valid_tx.inputs

  let modified_datum = SupervisorRegistryDatum {
    supervisor: test_supervisor,
    version: 5,
  }

  let modified_output = Output {
    ..registry_input.output,
    datum: InlineDatum(modified_datum),
  }

  let modified_input = Input { ..registry_input, output: modified_output }

  let invalid_tx = Transaction {
    ..valid_tx,
    inputs: [modified_input, funding_input],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 40: Reject a registry input without an inline datum.
test reject_missing_current_inline_datum() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [registry_input, funding_input] = valid_tx.inputs

  let modified_output = Output { ..registry_input.output, datum: NoDatum }

  let modified_input = Input { ..registry_input, output: modified_output }

  let invalid_tx = Transaction {
    ..valid_tx,
    inputs: [modified_input, funding_input],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 41: Reject replacement with the current supervisor.
test reject_same_current_supervisor() fail {
  let valid_tx = valid_registry_spend_transaction()

  validate_supervisor_replacement(valid_tx, test_supervisor)
}

// Test 42: Reject administrator as the new supervisor.
test reject_administrator_as_new_supervisor() fail {
  let valid_tx = valid_registry_spend_transaction()

  validate_supervisor_replacement(valid_tx, test_administrator)
}

// Test 43: Reject treasury as the new supervisor.
test reject_treasury_as_new_supervisor() fail {
  let valid_tx = valid_registry_spend_transaction()

  validate_supervisor_replacement(valid_tx, test_treasury)
}

// Test 44: Reject an invalid new supervisor key hash.
test reject_invalid_new_supervisor_key_hash() fail {
  let valid_tx = valid_registry_spend_transaction()

  validate_supervisor_replacement(valid_tx, #"ffff")
}

// Test 45: Reject an incorrect registry version increment.
test reject_incorrect_registry_version_increment() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let invalid_datum = SupervisorRegistryDatum {
    supervisor: test_new_supervisor,
    version: 5,
  }

  let modified_output = Output {
    ..continuing_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 46: Reject a supervisor different from the authorized redeemer.
test reject_unauthorized_supervisor_in_output() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let unauthorized_supervisor: VerificationKeyHash = #"99999999999999999999999999999999999999999999999999999999"

  let invalid_datum = SupervisorRegistryDatum {
    supervisor: unauthorized_supervisor,
    version: 1,
  }

  let modified_output = Output {
    ..continuing_output,
    datum: InlineDatum(invalid_datum),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 47: Reject a continuing output without the registry NFT.
test reject_continuing_output_without_nft() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let modified_output = Output {
    ..continuing_output,
    value: assets.from_lovelace(2000000),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 48: Reject moving the registry NFT to an ordinary wallet.
test reject_registry_nft_leaving_script() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let modified_output = Output {
    ..continuing_output,
    address: treasury_change.address,
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 49: Reject a reduction in the registry's locked ADA.
test reject_reduced_registry_lovelace() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let asset_name = evitrace_assets.derive_asset_name(test_seed)

  let modified_output = Output {
    ..continuing_output,
    value: assets.add(
      assets.from_lovelace(1000000),
      test_policy_id,
      asset_name,
      1,
    ),
  }

  let modified_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(10800000),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, modified_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 50: Reject additional assets in the continuing registry output.
test reject_extra_assets_in_continuing_output() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let modified_value = assets.add(
    continuing_output.value,
    test_supervisor,
    #"ffff",
    5,
  )

  let modified_output = Output { ..continuing_output, value: modified_value }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 51: Accept an increase in the registry's locked ADA.
test accept_increased_registry_lovelace() {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let asset_name = evitrace_assets.derive_asset_name(test_seed)

  let modified_output = Output {
    ..continuing_output,
    value: assets.add(
      assets.from_lovelace(3000000),
      test_policy_id,
      asset_name,
      1,
    ),
  }

  let modified_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(8800000),
  }

  let modified_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, modified_change],
  }

  validate_supervisor_replacement(modified_tx, test_new_supervisor)
}

// Test 52: Reject funding from a non-treasury wallet.
test reject_replacement_non_treasury_funding() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [registry_input, funding_input] = valid_tx.inputs

  let unauthorized_address = Address {
    payment_credential: VerificationKey(test_supervisor),
    stake_credential: None,
  }

  let modified_output = Output {
    ..funding_input.output,
    address: unauthorized_address,
  }

  let modified_input = Input { ..funding_input, output: modified_output }

  let invalid_tx = Transaction {
    ..valid_tx,
    inputs: [registry_input, modified_input],
    extra_signatories: [test_administrator, test_treasury, test_supervisor],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 53: Reject treasury change sent to another wallet.
test reject_replacement_unauthorized_change() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let unauthorized_address = Address {
    payment_credential: VerificationKey(test_supervisor),
    stake_credential: None,
  }

  let modified_change = Output {
    ..treasury_change,
    address: unauthorized_address,
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [continuing_output, modified_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 54: Reject unrelated token minting during replacement.
test reject_replacement_unrelated_minting() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let modified_change = Output {
    ..treasury_change,
    value: assets.add(treasury_change.value, test_supervisor, #"ffff", 1),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    mint: assets.from_asset(test_supervisor, #"ffff", 1),
    outputs: [continuing_output, modified_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 55: Reject staking reward withdrawals during replacement.
test reject_replacement_reward_withdrawal() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let modified_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(10800000),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    withdrawals: [Pair(VerificationKey(test_treasury), 1000000)],
    outputs: [continuing_output, modified_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 56: Reject network treasury donations during replacement.
test reject_replacement_treasury_donation() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let modified_change = Output {
    ..treasury_change,
    value: assets.from_lovelace(8800000),
  }

  let invalid_tx = Transaction {
    ..valid_tx,
    treasury_donation: Some(1000000),
    outputs: [continuing_output, modified_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}

// Test 57: Reject an updated registry without an inline datum.
test reject_missing_continuing_inline_datum() fail {
  let valid_tx = valid_registry_spend_transaction()

  expect [continuing_output, treasury_change] = valid_tx.outputs

  let modified_output = Output { ..continuing_output, datum: NoDatum }

  let invalid_tx = Transaction {
    ..valid_tx,
    outputs: [modified_output, treasury_change],
  }

  validate_supervisor_replacement(invalid_tx, test_new_supervisor)
}
