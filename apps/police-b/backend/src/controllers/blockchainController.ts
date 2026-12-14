import type { Request, Response } from 'express';
import { pool } from '../config/db.js';
import {
  getCardanoDeployment,
  getLocalDeployedInstitution,
  getTreasuryAddress,
  isBlockchainConfigured,
} from '../config/blockchain.js';
import {
  attachPartialWitness,
  prepareAcceptTransfer,
  prepareInitializeRegistry,
  prepareInitiateTransfer,
  prepareRegisterEvidence,
  prepareUpdateSupervisor,
  reconcileOperation,
  submitOperation,
} from '../services/blockchainService.js';

export async function getBlockchainStatus(_req: Request, res: Response) {
  if (!isBlockchainConfigured()) {
    res.json({
      configured: false,
      message:
        'Cardano integration not configured (missing BLOCKFROST_PROJECT_ID, CARDANO_TREASURY_ADDRESS, or cardano-deployment.json).',
    });
    return;
  }

  const deployment = getCardanoDeployment();
  const institution = getLocalDeployedInstitution();

  res.json({
    configured: true,
    network: deployment.network,
    institutionId: institution.id,
    treasuryAddress: getTreasuryAddress(),
    treasuryKeyHash: institution.institution.treasury,
    registryPolicyId: institution.registry.policyId,
    registryAddress: institution.registry.address,
    evidencePolicyId: deployment.evidence.policyId,
    evidenceAddress: deployment.evidence.address,
  });
}

export async function handleInitializeRegistry(req: Request, res: Response) {
  try {
    const { initial_supervisor } = (req.body ?? {}) as {
      initial_supervisor?: string;
    };
    if (!initial_supervisor) {
      res.status(400).json({ error: 'initial_supervisor key hash is required.' });
      return;
    }
    const result = await prepareInitializeRegistry({
      initialSupervisorKeyHash: initial_supervisor,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to prepare registry init';
    res.status(400).json({ error: message });
  }
}

export async function handleUpdateSupervisor(req: Request, res: Response) {
  try {
    const { new_supervisor } = (req.body ?? {}) as {
      new_supervisor?: string;
    };
    if (!new_supervisor) {
      res.status(400).json({ error: 'new_supervisor key hash is required.' });
      return;
    }
    const result = await prepareUpdateSupervisor({
      newSupervisorKeyHash: new_supervisor,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to prepare supervisor update';
    res.status(400).json({ error: message });
  }
}

export async function handlePrepareRegisterEvidence(req: Request, res: Response) {
  try {
    const evidenceId = String(req.params.id);
    const { officer_key_hash } = (req.body ?? {}) as {
      officer_key_hash?: string;
    };
    if (!officer_key_hash) {
      res.status(400).json({ error: 'officer_key_hash is required.' });
      return;
    }
    const result = await prepareRegisterEvidence({
      evidenceId,
      officerKeyHash: officer_key_hash,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to prepare evidence registration';
    res.status(400).json({ error: message });
  }
}

export async function handlePrepareInitiateTransfer(req: Request, res: Response) {
  try {
    const evidenceId = String(req.params.id);
    const { officer_key_hash, recipient_institution_id, event_id } =
      (req.body ?? {}) as {
        officer_key_hash?: string;
        recipient_institution_id?: string;
        event_id?: string;
      };
    if (!officer_key_hash || !recipient_institution_id) {
      res.status(400).json({
        error: 'officer_key_hash and recipient_institution_id are required.',
      });
      return;
    }
    const result = await prepareInitiateTransfer({
      evidenceId,
      officerKeyHash: officer_key_hash,
      recipientInstitutionId: recipient_institution_id,
      eventId: event_id,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to prepare transfer initiation';
    res.status(400).json({ error: message });
  }
}

export async function handlePrepareAcceptTransfer(req: Request, res: Response) {
  try {
    const evidenceId = String(req.params.id);
    const { officer_key_hash, policy_id, asset_name, event_id } =
      (req.body ?? {}) as {
        officer_key_hash?: string;
        policy_id?: string;
        asset_name?: string;
        event_id?: string;
      };
    if (!officer_key_hash) {
      res.status(400).json({ error: 'officer_key_hash is required.' });
      return;
    }
    const result = await prepareAcceptTransfer({
      evidenceId,
      officerKeyHash: officer_key_hash,
      policyId: policy_id,
      assetName: asset_name,
      eventId: event_id,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to prepare transfer acceptance';
    res.status(400).json({ error: message });
  }
}

export async function handleGetOperation(req: Request, res: Response) {
  const operationId = String(req.params.operationId);
  const opRes = await pool.query(
    'SELECT * FROM transaction_operations WHERE operation_id = $1',
    [operationId]
  );
  if (opRes.rowCount === 0) {
    res.status(404).json({ error: `Operation ${operationId} not found.` });
    return;
  }
  res.json(opRes.rows[0]);
}

export async function handleAttachWitness(req: Request, res: Response) {
  try {
    const operationId = String(req.params.operationId);
    const { witnessCbor } = (req.body ?? {}) as { witnessCbor?: string };
    if (!witnessCbor) {
      res.status(400).json({ error: 'witnessCbor is required.' });
      return;
    }
    const result = await attachPartialWitness(operationId, witnessCbor);
    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Invalid witness CBOR';
    res.status(400).json({ error: message });
  }
}

export async function handleSubmitOperation(req: Request, res: Response) {
  try {
    const operationId = String(req.params.operationId);
    const result = await submitOperation(operationId);
    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Submission failed';
    res.status(400).json({ error: message });
  }
}

export async function handleReconcileOperation(req: Request, res: Response) {
  try {
    const operationId = String(req.params.operationId);
    const result = await reconcileOperation(operationId);
    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Reconciliation failed';
    res.status(400).json({ error: message });
  }
}
export async function handleListOperations(_req: Request, res: Response) {
  const opRes = await pool.query(
    `SELECT operation_id, operation_type, evidence_id, event_id,
            unsigned_tx_cbor, signed_tx_cbor, expected_tx_id, submitted_tx_id,
            required_signers, collected_signatures, expected_state, status,
            last_error, created_at, updated_at
     FROM transaction_operations
     ORDER BY created_at DESC
     LIMIT 50`
  );
  res.json({ count: opRes.rowCount ?? 0, operations: opRes.rows });
}
