import { Router, type NextFunction, type Request, type Response } from 'express';
import { pool, query } from '../config/db.js';
import {
  generateId,
  hashEventPayload,
  signEventHash,
} from '../utils/crypto.js';

const router = Router();

async function authenticatePeer(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const providedKey = req.header('X-Api-Key');
  const sharedKey = process.env.INTER_INSTITUTION_API_KEY;

  if (!sharedKey) {
    next();
    return;
  }

  if (providedKey === sharedKey) {
    next();
    return;
  }

  const peerId = req.header('X-Institution-Id');
  if (peerId && providedKey) {
    const dbCheck = await query<{ api_key: string | null }>(
      'SELECT api_key FROM institutions WHERE institution_id = $1',
      [peerId]
    );
    if (dbCheck.rows[0]?.api_key === providedKey) {
      next();
      return;
    }
  }

  res.status(401).json({ error: 'Unauthorized inter-institution request.' });
}

router.use(authenticatePeer);

/**
 * 1. Receive incoming transfer notification from another institution.
 */
router.post('/transfers/notify', async (req: Request, res: Response) => {
  const { evidence, transfer_event } = (req.body ?? {}) as {
    evidence?: Record<string, string | null | undefined>;
    transfer_event?: Record<string, string | null | undefined>;
  };

  if (!evidence?.evidence_id || !evidence?.case_id || !evidence?.evidence_type) {
    res.status(400).json({
      error: 'evidence.evidence_id, evidence.case_id, and evidence.evidence_type are required.',
    });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO evidence (
        evidence_id, case_id, description, evidence_type, collection_date,
        location, collecting_officer, condition, seal_ref, file_hash,
        policy_id, asset_name, asset_unit, evidence_commitment, case_link_commitment,
        current_status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'IN_TRANSIT')
      ON CONFLICT (evidence_id) DO UPDATE SET
        current_status = 'IN_TRANSIT',
        condition = COALESCE(EXCLUDED.condition, evidence.condition),
        policy_id = COALESCE(EXCLUDED.policy_id, evidence.policy_id),
        asset_name = COALESCE(EXCLUDED.asset_name, evidence.asset_name),
        asset_unit = COALESCE(EXCLUDED.asset_unit, evidence.asset_unit),
        evidence_commitment = COALESCE(EXCLUDED.evidence_commitment, evidence.evidence_commitment),
        case_link_commitment = COALESCE(EXCLUDED.case_link_commitment, evidence.case_link_commitment),
        updated_at = NOW()`,
      [
        evidence.evidence_id,
        evidence.case_id,
        evidence.description ?? 'Transferred evidence item',
        evidence.evidence_type,
        evidence.collection_date ?? null,
        evidence.location ?? null,
        evidence.collecting_officer ?? null,
        evidence.condition ?? null,
        evidence.seal_ref ?? null,
        evidence.file_hash ?? null,
        evidence.policy_id ?? null,
        evidence.asset_name ?? null,
        evidence.asset_unit ?? null,
        evidence.evidence_commitment ?? null,
        evidence.case_link_commitment ?? null,
      ]
    );

    if (transfer_event?.event_id && transfer_event?.event_hash && transfer_event?.signature) {
      await client.query(
        `INSERT INTO events (
          event_id, evidence_id, event_type, from_institution, to_institution,
          officer_name, recorded_condition, event_timestamp, event_hash, signature, tx_id, tx_status
        ) VALUES ($1, $2, 'TRANSFER_INITIATED', $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (event_id) DO NOTHING`,
        [
          transfer_event.event_id,
          evidence.evidence_id,
          transfer_event.from_institution ?? 'UNKNOWN',
          transfer_event.to_institution ?? process.env.INSTITUTION_ID ?? 'POLICE_A',
          transfer_event.officer_name ?? null,
          transfer_event.recorded_condition ?? null,
          transfer_event.event_timestamp ?? new Date().toISOString(),
          transfer_event.event_hash,
          transfer_event.signature,
          transfer_event.tx_id ?? null,
          transfer_event.tx_status ?? 'Pending',
        ]
      );
    }

    await client.query('COMMIT');
    res.status(200).json({
      acknowledged: true,
      evidence_id: evidence.evidence_id,
      status: 'IN_TRANSIT',
    });
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Failed to process transfer notice';
    res.status(500).json({ error: message });
  } finally {
    client.release();
  }
});

/**
 * 2. Receive transfer receipt acknowledgement from the destination institution.
 */
router.post('/transfers/acknowledge', async (req: Request, res: Response) => {
  const {
    evidence_id,
    from_institution,
    to_institution,
    officer_name,
    recorded_condition,
    received_at,
    tx_id,
  } = (req.body ?? {}) as Record<string, string | undefined>;

  if (!evidence_id || !to_institution) {
    res.status(400).json({
      error: 'evidence_id and to_institution are required.',
    });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const evRes = await client.query(
      'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
      [evidence_id]
    );
    if (evRes.rowCount === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: `Evidence ${evidence_id} not found.` });
      return;
    }

    const evidence = evRes.rows[0];
    const eventId = generateId('EVT');
    const eventTimestamp = received_at || new Date().toISOString();
    const localId = from_institution || process.env.INSTITUTION_ID || 'POLICE_A';

    const eventPayload = {
      event_id: eventId,
      evidence_id,
      case_id: evidence.case_id,
      event_type: 'TRANSFER_ACKNOWLEDGED',
      from_institution: localId,
      to_institution,
      officer_name: officer_name ?? null,
      recorded_condition: recorded_condition ?? evidence.condition ?? null,
      file_hash: evidence.file_hash ?? null,
      event_timestamp: eventTimestamp,
    };
    const eventHash = hashEventPayload(eventPayload);
    const signature = signEventHash(eventHash);

    await client.query(
      `UPDATE evidence
       SET current_status = 'TRANSFERRED_CONFIRMED',
           updated_at = NOW()
       WHERE evidence_id = $1`,
      [evidence_id]
    );

    await client.query(
      `INSERT INTO events (
        event_id, evidence_id, event_type, from_institution, to_institution,
        officer_name, recorded_condition, event_timestamp, event_hash, signature, tx_id, tx_status
      ) VALUES ($1, $2, 'TRANSFER_ACKNOWLEDGED', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        eventId,
        evidence_id,
        localId,
        to_institution,
        officer_name ?? null,
        recorded_condition ?? evidence.condition ?? null,
        eventTimestamp,
        eventHash,
        signature,
        tx_id ?? null,
        tx_id ? 'Confirmed' : 'Pending',
      ]
    );

    await client.query('COMMIT');
    res.json({
      acknowledged: true,
      evidence_id,
      current_status: 'TRANSFERRED_CONFIRMED',
      ack_event_id: eventId,
    });
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Failed to record acknowledgement';
    res.status(500).json({ error: message });
  } finally {
    client.release();
  }
});

/**
 * 3. Receive examination report metadata & commitment from GAD.
 */
router.post('/reports', async (req: Request, res: Response) => {
  const {
    evidence_id,
    gad_institution_id,
    examiner_id,
    examiner_name,
    report_summary,
    report_file_hash,
    report_commitment,
    salt,
    tx_id,
  } = (req.body ?? {}) as Record<string, string | undefined>;

  if (!evidence_id || !report_file_hash) {
    res.status(400).json({
      error: 'evidence_id and report_file_hash are required.',
    });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const evRes = await client.query(
      'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
      [evidence_id]
    );
    if (evRes.rowCount === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: `Evidence ${evidence_id} not found.` });
      return;
    }

    const evidence = evRes.rows[0];
    const reportId = generateId('RPT');
    const gadId = gad_institution_id || req.header('X-Institution-Id') || 'GAD';

    const reportResult = await client.query(
      `INSERT INTO examination_reports (
        report_id, evidence_id, gad_institution_id, examiner_id, examiner_name,
        report_summary, report_file_hash, report_commitment, salt, tx_id, tx_status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        reportId,
        evidence_id,
        gadId,
        examiner_id ?? null,
        examiner_name ?? null,
        report_summary ?? null,
        report_file_hash,
        report_commitment ?? null,
        salt ?? null,
        tx_id ?? null,
        tx_id ? 'Confirmed' : 'Pending',
      ]
    );

    const eventId = generateId('EVT');
    const eventTimestamp = new Date().toISOString();
    const localId = process.env.INSTITUTION_ID || 'POLICE_A';

    const eventPayload = {
      event_id: eventId,
      evidence_id,
      case_id: evidence.case_id,
      event_type: 'REPORT_SHARED',
      from_institution: gadId,
      to_institution: localId,
      officer_name: examiner_name ?? null,
      recorded_condition: evidence.condition ?? null,
      file_hash: report_file_hash,
      event_timestamp: eventTimestamp,
    };
    const eventHash = hashEventPayload(eventPayload);
    const signature = signEventHash(eventHash);

    await client.query(
      `UPDATE evidence
       SET current_status = 'REPORT_RECEIVED',
           updated_at = NOW()
       WHERE evidence_id = $1`,
      [evidence_id]
    );

    await client.query(
      `INSERT INTO events (
        event_id, evidence_id, event_type, from_institution, to_institution,
        officer_name, recorded_condition, event_timestamp, event_hash, signature, tx_id, tx_status
      ) VALUES ($1, $2, 'REPORT_SHARED', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        eventId,
        evidence_id,
        gadId,
        localId,
        examiner_name ?? null,
        evidence.condition ?? null,
        eventTimestamp,
        eventHash,
        signature,
        tx_id ?? null,
        tx_id ? 'Confirmed' : 'Pending',
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      message: 'Examination report recorded',
      report: reportResult.rows[0],
    });
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Failed to store shared report';
    res.status(500).json({ error: message });
  } finally {
    client.release();
  }
});

/**
 * 4. Read-only peer lookup for evidence metadata & events.
 */
router.get('/evidence/:id', async (req: Request, res: Response) => {
  const evidenceId = String(req.params.id);
  const evRes = await query('SELECT * FROM evidence WHERE evidence_id = $1', [evidenceId]);
  if (evRes.rowCount === 0) {
    res.status(404).json({ error: `Evidence ${evidenceId} not found.` });
    return;
  }

  const [eventsRes, reportsRes] = await Promise.all([
    query('SELECT * FROM events WHERE evidence_id = $1 ORDER BY event_timestamp ASC', [evidenceId]),
    query('SELECT * FROM examination_reports WHERE evidence_id = $1 ORDER BY created_at ASC', [evidenceId]),
  ]);

  res.json({
    institution_id: process.env.INSTITUTION_ID,
    evidence: evRes.rows[0],
    events: eventsRes.rows,
    reports: reportsRes.rows,
  });
});

export default router;