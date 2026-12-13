import type { Request, Response } from 'express';
import { pool } from '../config/db.js';
import {
  generateId,
  hashEventPayload,
  signEventHash,
} from '../utils/crypto.js';
import {
  notifyPeerTransferAcknowledged,
  notifyPeerTransferInitiated,
} from '../services/interInstitutionClient.js';

const TRANSFERABLE_STATUSES = new Set([
  'REGISTERED',
  'IN_CUSTODY',
  'REPORT_RECEIVED',
]);

export async function initiateTransfer(req: Request, res: Response): Promise<void> {
  const evidenceId = String(req.params.id);
  const {
    to_institution,
    officer_name,
    recorded_condition,
  } = (req.body ?? {}) as Record<string, string | undefined>;

  if (!to_institution || !officer_name) {
    res.status(400).json({
      error: 'Missing required fields: to_institution, officer_name',
    });
    return;
  }

  const fromInstitution = process.env.INSTITUTION_ID || 'POLICE_A';
  const targetInstitution = to_institution.trim().toUpperCase().replace(/-/g, '_');

  if (targetInstitution === fromInstitution) {
    res.status(400).json({
      error: 'Cannot initiate transfer within the same institution',
    });
    return;
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existingResult = await client.query(
      'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
      [evidenceId]
    );

    if (existingResult.rowCount === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: `Evidence ${evidenceId} not found.` });
      return;
    }

    const evidence = existingResult.rows[0];

    if (!TRANSFERABLE_STATUSES.has(evidence.current_status)) {
      await client.query('ROLLBACK');
      res.status(409).json({
        error: `Evidence ${evidenceId} cannot be transferred while in status ${evidence.current_status}`,
      });
      return;
    }

    const eventId = generateId('EVT');
    const eventTimestamp = new Date().toISOString();
    const recordCondition = recorded_condition ?? evidence.condition ?? null;

    const eventPayload = {
      event_id: eventId,
      evidence_id: evidenceId,
      case_id: evidence.case_id,
      event_type: 'TRANSFER_INITIATED',
      from_institution: fromInstitution,
      to_institution: targetInstitution,
      officer_name,
      recorded_condition: recordCondition,
      file_hash: evidence.file_hash ?? null,
      event_timestamp: eventTimestamp,
    };

    const eventHash = hashEventPayload(eventPayload);
    const signature = signEventHash(eventHash);

    const updateEvidence = await client.query(
      `UPDATE evidence
       SET current_status = 'IN_TRANSIT',
           condition = COALESCE($2, condition),
           updated_at = NOW()
       WHERE evidence_id = $1
       RETURNING *`,
      [evidenceId, recorded_condition ?? null]
    );

    const eventResult = await client.query(
      `INSERT INTO events (
        event_id, evidence_id, event_type, from_institution, to_institution,
        officer_name, recorded_condition, event_timestamp, event_hash, signature, tx_status
      ) VALUES ($1, $2, 'TRANSFER_INITIATED', $3, $4, $5, $6, $7, $8, $9, 'Pending')
      RETURNING *`,
      [
        eventId,
        evidenceId,
        fromInstitution,
        targetInstitution,
        officer_name,
        recordCondition,
        eventTimestamp,
        eventHash,
        signature,
      ]
    );

    await client.query('COMMIT');

    const updatedEvidence = updateEvidence.rows[0];
    const createdEvent = eventResult.rows[0];

    // Push incoming transfer notice to the recipient institution's public API
    const peerNotification = await notifyPeerTransferInitiated(targetInstitution, {
      evidence: {
        evidence_id: updatedEvidence.evidence_id,
        case_id: updatedEvidence.case_id,
        description: updatedEvidence.description,
        evidence_type: updatedEvidence.evidence_type,
        collection_date: updatedEvidence.collection_date,
        location: updatedEvidence.location,
        collecting_officer: updatedEvidence.collecting_officer,
        condition: updatedEvidence.condition,
        seal_ref: updatedEvidence.seal_ref,
        file_hash: updatedEvidence.file_hash,
        policy_id: updatedEvidence.policy_id,
        asset_name: updatedEvidence.asset_name,
        asset_unit: updatedEvidence.asset_unit,
        evidence_commitment: updatedEvidence.evidence_commitment,
        case_link_commitment: updatedEvidence.case_link_commitment,
      },
      transfer_event: {
        event_id: createdEvent.event_id,
        from_institution: fromInstitution,
        to_institution: targetInstitution,
        officer_name,
        recorded_condition: recordCondition,
        event_timestamp: eventTimestamp,
        event_hash: eventHash,
        signature,
        tx_id: createdEvent.tx_id,
        tx_status: createdEvent.tx_status,
      },
    });

    res.status(200).json({
      message: 'Custody transfer initiated',
      evidence: updatedEvidence,
      event: createdEvent,
      peerNotification,
    });
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    const message =
      err instanceof Error ? err.message : 'Failed to initiate evidence custody transfer';
    res.status(500).json({ error: message });
  } finally {
    client.release();
  }
}

export async function receiveTransfer(req: Request, res: Response): Promise<void> {
  const evidenceId = String(req.params.id);
  const {
    from_institution,
    officer_name,
    recorded_condition,
    case_id,
    description,
    evidence_type,
    collection_date,
    location,
    collecting_officer,
    seal_ref,
    file_hash,
    policy_id,
    asset_name,
    asset_unit,
  } = (req.body ?? {}) as Record<string, string | undefined>;

  if (!from_institution || !officer_name) {
    res.status(400).json({
      error: 'Missing required fields: from_institution and officer_name are required',
    });
    return;
  }

  const toInstitution = process.env.INSTITUTION_ID || 'POLICE_A';
  const sourceInstitution = from_institution.trim().toUpperCase().replace(/-/g, '_');

  if (sourceInstitution === toInstitution) {
    res.status(400).json({
      error: 'Cannot receive transfer from the same institution',
    });
    return;
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existingResult = await client.query(
      'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
      [evidenceId]
    );

    let evidenceRow;

    if (existingResult.rowCount && existingResult.rowCount > 0) {
      const existing = existingResult.rows[0];

      if (existing.current_status !== 'IN_TRANSIT') {
        await client.query('ROLLBACK');
        res.status(409).json({
          error: `Evidence ${evidenceId} cannot be received while in status ${existing.current_status}`,
        });
        return;
      }

      const updated = await client.query(
        `UPDATE evidence
         SET current_status = 'IN_CUSTODY',
             condition = COALESCE($2, condition),
             policy_id = COALESCE($3, policy_id),
             asset_name = COALESCE($4, asset_name),
             asset_unit = COALESCE($5, asset_unit),
             updated_at = NOW()
         WHERE evidence_id = $1
         RETURNING *`,
        [
          evidenceId,
          recorded_condition ?? null,
          policy_id ?? null,
          asset_name ?? null,
          asset_unit ?? null,
        ]
      );
      evidenceRow = updated.rows[0];
    } else {
      if (!case_id || !description || !evidence_type) {
        await client.query('ROLLBACK');
        res.status(400).json({
          error: 'Evidence not found locally. Please provide case_id, description, and evidence_type',
        });
        return;
      }

      const inserted = await client.query(
        `INSERT INTO evidence (
          evidence_id, case_id, description, evidence_type, collection_date,
          location, collecting_officer, condition, seal_ref, file_path, file_hash,
          policy_id, asset_name, asset_unit, current_status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, $10, $11, $12, $13, 'IN_CUSTODY')
        RETURNING *`,
        [
          evidenceId,
          case_id,
          description,
          evidence_type,
          collection_date ?? null,
          location ?? null,
          collecting_officer ?? null,
          recorded_condition ?? null,
          seal_ref ?? null,
          file_hash ?? null,
          policy_id ?? null,
          asset_name ?? null,
          asset_unit ?? null,
        ]
      );
      evidenceRow = inserted.rows[0];
    }

    const eventId = generateId('EVT');
    const eventTimestamp = new Date().toISOString();
    const recordCondition = recorded_condition ?? evidenceRow.condition ?? null;

    const eventPayload = {
      event_id: eventId,
      evidence_id: evidenceId,
      case_id: evidenceRow.case_id,
      event_type: 'TRANSFER_RECEIVED',
      from_institution: sourceInstitution,
      to_institution: toInstitution,
      officer_name,
      recorded_condition: recordCondition,
      file_hash: evidenceRow.file_hash ?? null,
      event_timestamp: eventTimestamp,
    };

    const eventHash = hashEventPayload(eventPayload);
    const signature = signEventHash(eventHash);

    const eventResult = await client.query(
      `INSERT INTO events (
        event_id, evidence_id, event_type, from_institution, to_institution,
        officer_name, recorded_condition, event_timestamp, event_hash, signature, tx_status
      ) VALUES ($1, $2, 'TRANSFER_RECEIVED', $3, $4, $5, $6, $7, $8, $9, 'Pending')
      RETURNING *`,
      [
        eventId,
        evidenceId,
        sourceInstitution,
        toInstitution,
        officer_name,
        recordCondition,
        eventTimestamp,
        eventHash,
        signature,
      ]
    );

    await client.query('COMMIT');

    const createdEvent = eventResult.rows[0];

    // Send receipt acknowledgement back to the sending institution's public API
    const peerAcknowledgement = await notifyPeerTransferAcknowledged(
      sourceInstitution,
      {
        evidence_id: evidenceId,
        from_institution: sourceInstitution,
        to_institution: toInstitution,
        receive_event_id: createdEvent.event_id,
        officer_name,
        recorded_condition: recordCondition,
        received_at: eventTimestamp,
        event_hash: eventHash,
        signature,
        tx_id: createdEvent.tx_id,
      }
    );

    res.status(200).json({
      message: 'Custody transfer received',
      evidence: evidenceRow,
      event: createdEvent,
      peerAcknowledgement,
    });
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    const message =
      err instanceof Error ? err.message : 'Failed to receive the transfer';
    res.status(500).json({ error: message });
  } finally {
    client.release();
  }
}