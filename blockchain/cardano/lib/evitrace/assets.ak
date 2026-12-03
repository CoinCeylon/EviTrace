use aiken/cbor
use aiken/crypto
use aiken/primitive/bytearray
use cardano/transaction.{OutputReference}

// Derive a deterministic 32-byte NFT asset name
// from a unique seed UTxO reference
pub fn derive_asset_name(seed: OutputReference) -> ByteArray {
  crypto.blake2b_256(cbor.serialise(seed))
}

// Generate sample seed references for unit testing
fn sample_seed(output_index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    output_index,
  }
}

// Test 01: Asset name must contain exactly 32 bytes
test asset_name_has_correct_length() {
  let seed = sample_seed(0)

  bytearray.length(derive_asset_name(seed)) == 32
}

// Test 02: Indetical seed references produce identical names.
test same_seed_produces_same_asset_name() {
  let seed_a = sample_seed(0)
  let seed_b = sample_seed(0)

  derive_asset_name(seed_a) == derive_asset_name(seed_b)
}

// Test 03: Different outputs indices produce difference names
test different_indices_produce_different_asset_names() {
  let seed_a = sample_seed(0)
  let seed_b = sample_seed(1)

  derive_asset_name(seed_a) != derive_asset_name(seed_b)
}

// Test 04: Different transaction IDs produce different names
test different_transactions_produce_different_asset_names() {
  let seed_a = sample_seed(0)

  let seed_b = OutputReference {
    transaction_id: #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    output_index: 0,
  }

  derive_asset_name(seed_a) != derive_asset_name(seed_b)
}
