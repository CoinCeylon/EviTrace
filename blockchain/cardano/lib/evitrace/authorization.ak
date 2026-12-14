use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/primitive/bytearray
use cardano/address.{Script}
use cardano/assets
use cardano/transaction.{InlineDatum, Transaction}
use evitrace/types.{Institution, SupervisorRegistryDatum}

// Validate the trusted institution configuration
pub fn valid_institutions(institutions: List<Institution>) -> Bool {
  and {
    institutions != [],
    list.all(
      institutions,
      fn(institution) {
        and {
          bytearray.length(institution.treasury) == 28,
          bytearray.length(institution.registry_policy_id) == 28,
          bytearray.length(institution.registry_asset_name) == 32,
          list.length(
            list.filter(
              institutions,
              fn(other) { other.treasury == institution.treasury },
            ),
          ) == 1,
          list.length(
            list.filter(
              institutions,
              fn(other) {
                other.registry_policy_id == institution.registry_policy_id
              },
            ),
          ) == 1,
        }
      },
    ),
  }
}

// Resolve an institution using its treasury identity
pub fn find_institution(
  institutions: List<Institution>,
  treasury: VerificationKeyHash,
) -> Institution {
  let matches = list.filter(
    institutions,
    fn(institution) { institution.treasury == treasury },
  )

  expect [institution] = matches

  institution
}

// Authenticate the current supervisor using the genuine registry
pub fn resolve_supervisor(
  institution: Institution,
  transaction: Transaction,
) -> VerificationKeyHash {
  let registry_inputs = list.filter(
    transaction.reference_inputs,
    fn(input) {
      assets.quantity_of(
        input.output.value,
        institution.registry_policy_id,
        institution.registry_asset_name,
      ) == 1
    },
  )

  expect [registry_input] = registry_inputs

  let registry_output = registry_input.output

  // Verify the canonical registry script address
  expect
    registry_output.address.payment_credential == Script(
      institution.registry_policy_id,
    )

  expect registry_output.address.stake_credential == None

  // Verify that only ADA and the genuine registry NFT are present
  expect
    registry_output.value == assets.add(
      assets.from_lovelace(assets.lovelace_of(registry_output.value)),
      institution.registry_policy_id,
      institution.registry_asset_name,
      1,
    )

  // Decode and validate the current registry datum
  expect InlineDatum(raw_datum) = registry_output.datum

  expect registry_datum: SupervisorRegistryDatum = raw_datum

  expect registry_datum.version >= 0

  expect bytearray.length(registry_datum.supervisor) == 28

  expect registry_datum.supervisor != institution.treasury

  registry_datum.supervisor
}

// Require three distinct institutional signing keys
pub fn authorize_operation(
  institution: Institution,
  officer: VerificationKeyHash,
  transaction: Transaction,
) -> Bool {
  let supervisor = resolve_supervisor(institution, transaction)

  let treasury = institution.treasury

  and {
    bytearray.length(officer) == 28,
    bytearray.length(treasury) == 28,
    officer != supervisor,
    officer != treasury,
    supervisor != treasury,
    list.has(transaction.extra_signatories, officer),
    list.has(transaction.extra_signatories, supervisor),
    list.has(transaction.extra_signatories, treasury),
  }
}
