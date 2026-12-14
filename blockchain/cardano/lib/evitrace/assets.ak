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

// Cross-language CBOR and asset name compatibility tests

// Shared seed used by Python and TypeScript SDK test vectors.

fn compatibility_seed(output_index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"abababababababababababababababababababababababababababababababab",
    output_index,
  }
}

// Verify both the serialized bytes and the derived asset name.

fn verify_compatibility_vector(
  output_index: Int,
  expected_cbor: ByteArray,
  expected_asset_name: ByteArray,
) -> Bool {
  let seed = compatibility_seed(output_index)

  and {
    cbor.serialise(seed) == expected_cbor,
    derive_asset_name(seed) == expected_asset_name,
  }
}

// Independent compatibility vectors

test compatibility_vector_index_0() {
  verify_compatibility_vector(
    0,
    #"d8799f5820abababababababababababababababababababababababababababababababab00ff",
    #"25d43aad349bd095ecfccad664d3796580d0a4d7368a16755942107b739dac9c",
  )
}

test compatibility_vector_index_1() {
  verify_compatibility_vector(
    1,
    #"d8799f5820abababababababababababababababababababababababababababababababab01ff",
    #"3f5e80ca994085458f9c44ca4a9ddefdbf590a69e152b64264ddb7c7695135ba",
  )
}

test compatibility_vector_index_23() {
  verify_compatibility_vector(
    23,
    #"d8799f5820abababababababababababababababababababababababababababababababab17ff",
    #"10f691a37c0211dccf6a915f665b40a05d706dee4f91f0c9685f4521e343bde8",
  )
}

test compatibility_vector_index_24() {
  verify_compatibility_vector(
    24,
    #"d8799f5820abababababababababababababababababababababababababababababababab1818ff",
    #"3ddd07517205dd8a745887c33a09da0e4a5d63dca1f151ceeedaeeda0551c52b",
  )
}

test compatibility_vector_index_255() {
  verify_compatibility_vector(
    255,
    #"d8799f5820abababababababababababababababababababababababababababababababab18ffff",
    #"639a629d06f0b413b380f8226dd6e2e6b5608f182e9cffef61fdf6811961251a",
  )
}

test compatibility_vector_index_256() {
  verify_compatibility_vector(
    256,
    #"d8799f5820abababababababababababababababababababababababababababababababab190100ff",
    #"20ab148acb22ca5f55ebd0ac17d26c28698fb9d158e8f12675ea21738edcf5a2",
  )
}

test compatibility_vector_index_65535() {
  verify_compatibility_vector(
    65535,
    #"d8799f5820abababababababababababababababababababababababababababababababab19ffffff",
    #"27f7259c0243ea9644c15dcf7aaaf6d51d0617e2bae3804035e12d5387bb41a7",
  )
}
