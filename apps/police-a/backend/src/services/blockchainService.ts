import {
  buildAcceptEvidenceTransferTx,
  buildInitializeSupervisorRegistryTx,
  buildInitiateEvidenceTransferTx,
  buildRegisterEvidenceTx,
  buildUpdateSupervisorTx,
  deserializeEvidenceDatum,
  deserializeSupervisorRegistryDatum,
  getTransactionBodyHash,
  mergeTransactionWitnesses,
  submitSignedTransaction,
  type EvidenceAssetId,
  type HexString,
} from '@evitrace/blockchain-sdk';
import { pool } from '../config/db.js';
import {
  createCardanoBuilder,
  getCardanoDeployment,
  getCardanoProvider,
  getLocalDeployedInstitution,
  getLocalSdkInstitutionId,
} from '../config/blockchain.js';
import { generateId } from '../utils/crypto.js';
import {
  computeSaltedCommitment,
  persistentCommitmentOpening,
} from './commitmentService.js';
import {
  fetchCurrentStateUtxo,
  prepareTreasuryFunding,
  reserveTransactionInputs,
} from './treasuryService.js';

function stringifyBigInt(obj: unknown): string {
  return JSON.stringify(obj, (_key, value) =>
    typeof value === 'bigint' ? value.toString() : value
  );
}

/**
 * 1. Prepare Supervisor Registry initialization (Administrator + Treasury signers).
 */
export async function prepareInitializeRegistry(params: {
  initialSupervisorKeyHash: string;
  lockedLovelace?: bigint;
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const institution = getLocalDeployedInstitution();
    const { funding } = await prepareTreasuryFunding(client);

    // Ensure the configured Registry seed UTxO is included in fundingUtxos
    const provider = getCardanoProvider();
    const seedUtxos = await provider.fetchUTxOs(
      institution.seed.transactionId,
      institution.seed.outputIndex
    );
    if (seedUtxos.length === 0) {
      throw new Error(
        `Registry seed UTxO ${institution.seed.transactionId}#${institution.seed.outputIndex} not found.`
      );
    }

    const alreadyPresent = funding.fundingUtxos.some(
      (u) =>
        u.input.txHash.toLowerCase() ===
          institution.seed.transactionId.toLowerCase() &&
        u.input.outputIndex === institution.seed.outputIndex
    );
    if (!alreadyPresent) {
      funding.fundingUtxos.push(seedUtxos[0]);
    }

    const result = await buildInitializeSupervisorRegistryTx(
      createCardanoBuilder(),
      {
        institution,
        funding,
        initialSupervisor: params.initialSupervisorKeyHash.toLowerCase(),
        lockedLovelace: params.lockedLovelace ?? 3_000_000n,
      }
    );

    const operationId = generateId('OP');
    const transactionId = getTransactionBodyHash(result.unsignedTx);

    await client.query(
      `INSERT INTO transaction_operations (
        operation_id, operation_type, unsigned_tx_cbor, expected_tx_id,
        required_signers, expected_state, status
      ) VALUES ($1, 'INITIALIZE_REGISTRY', $2, $3, $4::jsonb, $5::jsonb, 'AWAITING_SIGNATURES')`,
      [
        operationId,
        result.unsignedTx,
        transactionId,
        JSON.stringify(result.requiredSigners),
        stringifyBigInt({
          registryAssetUnit: result.registryAssetUnit,
          registryAddress: result.registryAddress,
          supervisor: params.initialSupervisorKeyHash.toLowerCase(),
          version: '0',
        }),
      ]
    );

    await reserveTransactionInputs(client, operationId, result.unsignedTx);
    await client.query('COMMIT');

    return {
      operationId,
      transactionId,
      unsignedTx: result.unsignedTx,
      requiredSigners: result.requiredSigners,
      registryAssetUnit: result.registryAssetUnit,
      status: 'AWAITING_SIGNATURES',
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * 2. Prepare Supervisor rotation (Administrator + Treasury signers).
 */
export async function prepareUpdateSupervisor(params: {
  newSupervisorKeyHash: string;
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const institution = getLocalDeployedInstitution();
    const { funding } = await prepareTreasuryFunding(client);
    const registryUtxo = await fetchCurrentStateUtxo(
      institution.registry.address,
      institution.registry.registryAssetUnit
    );

    const result = await buildUpdateSupervisorTx(createCardanoBuilder(), {
      institution,
      funding,
      registryUtxo,
      newSupervisor: params.newSupervisorKeyHash.toLowerCase(),
    });

    const operationId = generateId('OP');
    const transactionId = getTransactionBodyHash(result.unsignedTx);

    await client.query(
      `INSERT INTO transaction_operations (
        operation_id, operation_type, unsigned_tx_cbor, expected_tx_id,
        required_signers, expected_state, status
      ) VALUES ($1, 'UPDATE_SUPERVISOR', $2, $3, $4::jsonb, $5::jsonb, 'AWAITING_SIGNATURES')`,
      [
        operationId,
        result.unsignedTx,
        transactionId,
        JSON.stringify(result.requiredSigners),
        stringifyBigInt({
          registryAssetUnit: result.registryAssetUnit,
          registryAddress: result.registryAddress,
          newSupervisor: result.newSupervisor,
          newVersion: result.newVersion,
        }),
      ]
    );

    await reserveTransactionInputs(client, operationId, result.unsignedTx);
    await client.query('COMMIT');

    return {
      operationId,
      transactionId,
      unsignedTx: result.unsignedTx,
      requiredSigners: result.requiredSigners,
      status: 'AWAITING_SIGNATURES',
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * 3. Prepare on-chain Evidence Registration (mints Evidence NFT with 32-byte commitments).
 */
export async function prepareRegisterEvidence(params: {
  evidenceId: string;
  officerKeyHash: string;
  lockedLovelace?: bigint;
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const evRes = await client.query(
      'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
      [params.evidenceId]
    );
    if (evRes.rowCount === 0) {
      throw new Error(`Evidence ${params.evidenceId} not found.`);
    }
    const evidence = evRes.rows[0];

    if (evidence.asset_unit) {
      throw new Error(
        `Evidence ${params.evidenceId} already has on-chain asset ${evidence.asset_unit}.`
      );
    }

    const evtRes = await client.query(
      `SELECT * FROM events
       WHERE evidence_id = $1 AND event_type = 'REGISTERED'
       ORDER BY created_at ASC LIMIT 1`,
      [params.evidenceId]
    );
    const regEvent = evtRes.rows[0];

    const deployment = getCardanoDeployment();
    const institution = getLocalDeployedInstitution();
    const localInstitutionId = getLocalSdkInstitutionId();

    const { funding, seed } = await prepareTreasuryFunding(client, {
      requiredSeedUtxo: true,
    });
    if (!seed) {
      throw new Error('Failed to select an Evidence seed UTxO.');
    }

    const registryUtxo = await fetchCurrentStateUtxo(
      institution.registry.address,
      institution.registry.registryAssetUnit
    );

    // Compute salted 32-byte commitments
    const evidencePayload = {
      evidence_id: evidence.evidence_id,
      file_hash: evidence.file_hash ?? '',
      evidence_type: evidence.evidence_type,
      seal_ref: evidence.seal_ref ?? null,
    };
    const evidenceComm = computeSaltedCommitment(
      'evitrace:evidence:v1',
      evidencePayload
    );

    const caseLinkPayload = {
      case_id: evidence.case_id,
      evidence_id: evidence.evidence_id,
      seed_tx_hash: seed.transactionId,
      seed_output_index: seed.outputIndex,
    };
    const caseLinkComm = computeSaltedCommitment(
      'evitrace:case-link:v1',
      caseLinkPayload
    );

    const eventPayload = {
      event_id: regEvent?.event_id ?? null,
      event_type: 'REGISTERED',
      evidence_id: evidence.evidence_id,
      event_hash: regEvent?.event_hash ?? '',
    };
    const eventComm = computeSaltedCommitment(
      'evitrace:event:v1',
      eventPayload
    );

    const result = await buildRegisterEvidenceTx(createCardanoBuilder(), {
      deployment,
      institutionId: localInstitutionId,
      funding,
      registryUtxo,
      seed,
      officer: params.officerKeyHash.toLowerCase(),
      caseLinkCommitment: caseLinkComm.commitment,
      evidenceCommitment: evidenceComm.commitment,
      eventCommitment: eventComm.commitment,
      lockedLovelace: params.lockedLovelace ?? 3_000_000n,
    });

    const operationId = generateId('OP');
    const transactionId = getTransactionBodyHash(result.unsignedTx);

    await persistentCommitmentOpening(client, {
      evidenceId: evidence.evidence_id,
      eventId: regEvent?.event_id ?? null,
      commitmentType: 'EVIDENCE',
      canonicalPayload: evidencePayload,
      salt: evidenceComm.salt,
      commitment: evidenceComm.commitment,
    });

    await persistentCommitmentOpening(client, {
      evidenceId: evidence.evidence_id,
      eventId: regEvent?.event_id ?? null,
      commitmentType: 'CASE_LINK',
      canonicalPayload: caseLinkPayload,
      salt: caseLinkComm.salt,
      commitment: caseLinkComm.commitment,
    });

    await persistentCommitmentOpening(client, {
      evidenceId: evidence.evidence_id,
      eventId: regEvent?.event_id ?? null,
      commitmentType: 'EVENT',
      canonicalPayload: eventPayload,
      salt: eventComm.salt,
      commitment: eventComm.commitment,
    });

    await client.query(
      `INSERT INTO transaction_operations (
        operation_id, operation_type, evidence_id, event_id,
        unsigned_tx_cbor, expected_tx_id, required_signers, expected_state, status
      ) VALUES ($1, 'REGISTER_EVIDENCE', $2, $3, $4, $5, $6::jsonb, $7::jsonb, 'AWAITING_SIGNATURES')`,
      [
        operationId,
        evidence.evidence_id,
        regEvent?.event_id ?? null,
        result.unsignedTx,
        transactionId,
        JSON.stringify(result.requiredSigners),
        stringifyBigInt({
          policyId: result.assetId.policyId,
          assetName: result.assetId.assetName,
          assetUnit: result.assetUnit,
          evidenceAddress: result.evidenceAddress,
          datum: result.datum,
        }),
      ]
    );

    await reserveTransactionInputs(client, operationId, result.unsignedTx);
    await client.query('COMMIT');

    return {
      operationId,
      transactionId,
      unsignedTx: result.unsignedTx,
      requiredSigners: result.requiredSigners,
      assetId: result.assetId,
      assetUnit: result.assetUnit,
      status: 'AWAITING_SIGNATURES',
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * 4. Prepare on-chain Custody Transfer Initiation (custodian -> pendingRecipient).
 */
export async function prepareInitiateTransfer(params: {
  evidenceId: string;
  officerKeyHash: string;
  recipientInstitutionId: string;
  eventId?: string;
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const evRes = await client.query(
      'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
      [params.evidenceId]
    );
    if (evRes.rowCount === 0) {
      throw new Error(`Evidence ${params.evidenceId} not found.`);
    }
    const evidence = evRes.rows[0];
    if (!evidence.policy_id || !evidence.asset_name || !evidence.asset_unit) {
      throw new Error(
        `Evidence ${params.evidenceId} is not registered on Cardano yet.`
      );
    }

    const deployment = getCardanoDeployment();
    const institution = getLocalDeployedInstitution();
    const localInstitutionId = getLocalSdkInstitutionId();
    const { funding } = await prepareTreasuryFunding(client);

    const registryUtxo = await fetchCurrentStateUtxo(
      institution.registry.address,
      institution.registry.registryAssetUnit
    );
    const evidenceUtxo = await fetchCurrentStateUtxo(
      deployment.evidence.address,
      evidence.asset_unit
    );

    const assetId: EvidenceAssetId = {
      policyId: evidence.policy_id,
      assetName: evidence.asset_name,
    };

    const recipientSdkId = params.recipientInstitutionId
      .trim()
      .toLowerCase()
      .replace(/_/g, '-');

    const eventPayload = {
      event_id: params.eventId ?? null,
      event_type: 'TRANSFER_INITIATED',
      evidence_id: evidence.evidence_id,
      from_institution: localInstitutionId,
      to_institution: recipientSdkId,
    };
    const eventComm = computeSaltedCommitment(
      'evitrace:event:v1',
      eventPayload
    );

    const result = await buildInitiateEvidenceTransferTx(
      createCardanoBuilder(),
      {
        deployment,
        institutionId: localInstitutionId,
        funding,
        registryUtxo,
        evidenceUtxo,
        assetId,
        officer: params.officerKeyHash.toLowerCase(),
        recipientInstitutionId: recipientSdkId,
        eventCommitment: eventComm.commitment,
      }
    );

    const operationId = generateId('OP');
    const transactionId = getTransactionBodyHash(result.unsignedTx);

    await persistentCommitmentOpening(client, {
      evidenceId: evidence.evidence_id,
      eventId: params.eventId ?? null,
      commitmentType: 'EVENT',
      canonicalPayload: eventPayload,
      salt: eventComm.salt,
      commitment: eventComm.commitment,
    });

    await client.query(
      `INSERT INTO transaction_operations (
        operation_id, operation_type, evidence_id, event_id,
        unsigned_tx_cbor, expected_tx_id, required_signers, expected_state, status
      ) VALUES ($1, 'INITIATE_TRANSFER', $2, $3, $4, $5, $6::jsonb, $7::jsonb, 'AWAITING_SIGNATURES')`,
      [
        operationId,
        evidence.evidence_id,
        params.eventId ?? null,
        result.unsignedTx,
        transactionId,
        JSON.stringify(result.requiredSigners),
        stringifyBigInt({
          policyId: result.assetId.policyId,
          assetName: result.assetId.assetName,
          assetUnit: result.assetUnit,
          evidenceAddress: result.evidenceAddress,
          datum: result.datum,
        }),
      ]
    );

    await reserveTransactionInputs(client, operationId, result.unsignedTx);
    await client.query('COMMIT');

    return {
      operationId,
      transactionId,
      unsignedTx: result.unsignedTx,
      requiredSigners: result.requiredSigners,
      status: 'AWAITING_SIGNATURES',
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * 5. Prepare on-chain Custody Transfer Acceptance (pendingRecipient -> custodian).
 */
export async function prepareAcceptTransfer(params: {
  evidenceId: string;
  officerKeyHash: string;
  policyId?: string;
  assetName?: string;
  eventId?: string;
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const evRes = await client.query(
      'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
      [params.evidenceId]
    );
    if (evRes.rowCount === 0) {
      throw new Error(`Evidence ${params.evidenceId} not found.`);
    }
    const evidence = evRes.rows[0];

    const deployment = getCardanoDeployment();
    const policyId = params.policyId || evidence.policy_id || deployment.evidence.policyId;
    const assetName = params.assetName || evidence.asset_name;

    if (!policyId || !assetName) {
      throw new Error(
        `Missing assetName for incoming cross-station evidence ${params.evidenceId}.`
      );
    }

    const assetUnit = `${policyId}${assetName}`;
    const institution = getLocalDeployedInstitution();
    const localInstitutionId = getLocalSdkInstitutionId();
    const { funding } = await prepareTreasuryFunding(client);

    const registryUtxo = await fetchCurrentStateUtxo(
      institution.registry.address,
      institution.registry.registryAssetUnit
    );
    const evidenceUtxo = await fetchCurrentStateUtxo(
      deployment.evidence.address,
      assetUnit
    );

    const assetId: EvidenceAssetId = { policyId, assetName };

    const eventPayload = {
      event_id: params.eventId ?? null,
      event_type: 'TRANSFER_RECEIVED',
      evidence_id: evidence.evidence_id,
      to_institution: localInstitutionId,
    };
    const eventComm = computeSaltedCommitment(
      'evitrace:event:v1',
      eventPayload
    );

    const result = await buildAcceptEvidenceTransferTx(
      createCardanoBuilder(),
      {
        deployment,
        institutionId: localInstitutionId,
        funding,
        registryUtxo,
        evidenceUtxo,
        assetId,
        officer: params.officerKeyHash.toLowerCase(),
        eventCommitment: eventComm.commitment,
      }
    );

    const operationId = generateId('OP');
    const transactionId = getTransactionBodyHash(result.unsignedTx);

    await persistentCommitmentOpening(client, {
      evidenceId: evidence.evidence_id,
      eventId: params.eventId ?? null,
      commitmentType: 'EVENT',
      canonicalPayload: eventPayload,
      salt: eventComm.salt,
      commitment: eventComm.commitment,
    });

    await client.query(
      `INSERT INTO transaction_operations (
        operation_id, operation_type, evidence_id, event_id,
        unsigned_tx_cbor, expected_tx_id, required_signers, expected_state, status
      ) VALUES ($1, 'ACCEPT_TRANSFER', $2, $3, $4, $5, $6::jsonb, $7::jsonb, 'AWAITING_SIGNATURES')`,
      [
        operationId,
        evidence.evidence_id,
        params.eventId ?? null,
        result.unsignedTx,
        transactionId,
        JSON.stringify(result.requiredSigners),
        stringifyBigInt({
          policyId: result.assetId.policyId,
          assetName: result.assetId.assetName,
          assetUnit: result.assetUnit,
          evidenceAddress: result.evidenceAddress,
          datum: result.datum,
        }),
      ]
    );

    await reserveTransactionInputs(client, operationId, result.unsignedTx);
    await client.query('COMMIT');

    return {
      operationId,
      transactionId,
      unsignedTx: result.unsignedTx,
      requiredSigners: result.requiredSigners,
      status: 'AWAITING_SIGNATURES',
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * 6. Verify and merge a partial witness set from a CIP-30 wallet (or server signer).
 */
export async function attachPartialWitness(
  operationId: string,
  witnessCbor: HexString
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const opRes = await client.query(
      'SELECT * FROM transaction_operations WHERE operation_id = $1 FOR UPDATE',
      [operationId]
    );
    if (opRes.rowCount === 0) {
      throw new Error(`Operation ${operationId} not found.`);
    }
    const op = opRes.rows[0];

    if (
      op.status !== 'AWAITING_SIGNATURES' &&
      op.status !== 'READY_FOR_SUBMISSION'
    ) {
      throw new Error(
        `Cannot attach witness while operation is in status '${op.status}'.`
      );
    }

    const baseTx = op.signed_tx_cbor || op.unsigned_tx_cbor;
    const merged = await mergeTransactionWitnesses(baseTx, [witnessCbor]);

    const nextStatus = merged.isComplete
      ? 'READY_FOR_SUBMISSION'
      : 'AWAITING_SIGNATURES';

    await client.query(
      `UPDATE transaction_operations
       SET signed_tx_cbor = $2,
           collected_signatures = $3::jsonb,
           status = $4,
           updated_at = NOW()
       WHERE operation_id = $1`,
      [
        operationId,
        merged.transactionCbor,
        JSON.stringify({
          signedBy: merged.signedBy,
          missingSigners: merged.missingSigners,
        }),
        nextStatus,
      ]
    );

    await client.query('COMMIT');

    return {
      operationId,
      transactionId: merged.transactionId,
      requiredSigners: merged.requiredSigners,
      signedBy: merged.signedBy,
      missingSigners: merged.missingSigners,
      isComplete: merged.isComplete,
      status: nextStatus,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * 7. Broadcast a fully signed transaction to Cardano Preprod.
 */
export async function submitOperation(operationId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const opRes = await client.query(
      'SELECT * FROM transaction_operations WHERE operation_id = $1 FOR UPDATE',
      [operationId]
    );
    if (opRes.rowCount === 0) {
      throw new Error(`Operation ${operationId} not found.`);
    }
    const op = opRes.rows[0];

    if (op.submitted_tx_id) {
      await client.query('COMMIT');
      return {
        operationId,
        transactionId: op.submitted_tx_id,
        status: op.status,
      };
    }

    if (!op.signed_tx_cbor) {
      throw new Error('No signatures have been attached to this operation.');
    }

    const provider = getCardanoProvider();
    const txId = await submitSignedTransaction(
      provider,
      op.signed_tx_cbor,
      op.expected_tx_id
    );

    await client.query(
      `UPDATE transaction_operations
       SET submitted_tx_id = $2,
           status = 'SUBMITTED',
           updated_at = NOW()
       WHERE operation_id = $1`,
      [operationId, txId]
    );

    await client.query(
      `UPDATE utxo_reservations
       SET status = 'CONSUMED', updated_at = NOW()
       WHERE operation_id = $1`,
      [operationId]
    );

    if (op.event_id) {
      await client.query(
        `UPDATE events
         SET tx_id = $2, tx_status = 'Submitted'
         WHERE event_id = $1`,
        [op.event_id, txId]
      );
    }

    await client.query('COMMIT');

    return {
      operationId,
      transactionId: txId,
      status: 'SUBMITTED',
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * 8. Check on-chain confirmation & synchronize local PostgreSQL state from the UTxO datum.
 */
export async function reconcileOperation(operationId: string) {
  const opRes = await pool.query(
    'SELECT * FROM transaction_operations WHERE operation_id = $1',
    [operationId]
  );
  if (opRes.rowCount === 0) {
    throw new Error(`Operation ${operationId} not found.`);
  }
  const op = opRes.rows[0];
  const txId = op.submitted_tx_id || op.expected_tx_id;

  const provider = getCardanoProvider();
  let txInfo;
  try {
    txInfo = await provider.fetchTxInfo(txId);
  } catch {
    return {
      operationId,
      transactionId: txId,
      confirmed: false,
      status: op.status,
    };
  }

  if (!txInfo || txInfo.hash !== txId || !txInfo.block) {
    return {
      operationId,
      transactionId: txId,
      confirmed: false,
      status: op.status,
    };
  }

  const expected = op.expected_state || {};

  // Verify Evidence state UTxO & datum if this was an Evidence operation
  if (
    op.evidence_id &&
    expected.evidenceAddress &&
    expected.assetUnit
  ) {
    const stateUtxo = await fetchCurrentStateUtxo(
      expected.evidenceAddress,
      expected.assetUnit
    );
    const datum = deserializeEvidenceDatum(stateUtxo.output.plutusData!);

    await pool.query(
      `UPDATE evidence
       SET policy_id = $2,
           asset_name = $3,
           asset_unit = $4,
           evidence_commitment = $5,
           case_link_commitment = $6,
           current_state_tx_id = $7,
           current_state_output_index = $8,
           current_version = $9,
           on_chain_custodian = $10,
           pending_recipient = $11,
           verification_status = 'VERIFIED',
           updated_at = NOW()
       WHERE evidence_id = $1`,
      [
        op.evidence_id,
        expected.policyId,
        expected.assetName,
        expected.assetUnit,
        datum.evidenceCommitment,
        datum.caseLinkCommitment,
        stateUtxo.input.txHash,
        stateUtxo.input.outputIndex,
        datum.version.toString(),
        datum.custodian,
        datum.pendingRecipient,
      ]
    );
  }

  // Verify Registry state if this was a Registry operation
  if (expected.registryAddress && expected.registryAssetUnit) {
    const regUtxo = await fetchCurrentStateUtxo(
      expected.registryAddress,
      expected.registryAssetUnit
    );
    deserializeSupervisorRegistryDatum(regUtxo.output.plutusData!);
  }

  if (op.event_id) {
    await pool.query(
      `UPDATE events
       SET tx_id = $2, tx_status = 'Confirmed'
       WHERE event_id = $1`,
      [op.event_id, txId]
    );
  }

  await pool.query(
    `UPDATE transaction_operations
     SET status = 'VERIFIED', updated_at = NOW()
     WHERE operation_id = $1`,
    [operationId]
  );

  return {
    operationId,
    transactionId: txId,
    confirmed: true,
    block: txInfo.block,
    status: 'VERIFIED',
  };
}