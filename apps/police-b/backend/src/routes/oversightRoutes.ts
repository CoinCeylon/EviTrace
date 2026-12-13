import { Router, type NextFunction, type Request, type Response } from 'express';
import { query } from '../config/db.js';

const router = Router();

function authenticateOversight(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const requiredKey = process.env.OVERSIGHT_API_KEY;
  if (!requiredKey) {
    next();
    return;
  }

  if (req.header('X-Oversight-Key') !== requiredKey) {
    res.status(401).json({ error: 'Invalid or missing X-Oversight-Key.' });
    return;
  }

  next();
}

router.use(authenticateOversight);

router.get('/evidence', async (_req: Request, res: Response) => {
  const result = await query(
    `SELECT
       evidence_id, case_id, evidence_type, current_status,
       file_hash, policy_id, asset_name, asset_unit,
       evidence_commitment, case_link_commitment,
       current_state_tx_id, current_state_output_index,
       current_version, on_chain_custodian, pending_recipient,
       verification_status, created_at, updated_at
     FROM evidence
     ORDER BY created_at DESC`
  );

  res.json({
    institution_id: process.env.INSTITUTION_ID,
    institution_name: process.env.INSTITUTION_NAME,
    count: result.rowCount,
    evidence: result.rows,
  });
});

router.get('/evidence/:id/audit', async (req: Request, res: Response) => {
  const evidenceId = String(req.params.id);

  const evRes = await query('SELECT * FROM evidence WHERE evidence_id = $1', [evidenceId]);
  if (evRes.rowCount === 0) {
    res.status(404).json({ error: `Evidence ${evidenceId} not found.` });
    return;
  }

  const [eventsRes, openingsRes, reportsRes, opsRes] = await Promise.all([
    query(
      'SELECT * FROM events WHERE evidence_id = $1 ORDER BY event_timestamp ASC',
      [evidenceId]
    ),
    query(
      `SELECT opening_id, event_id, commitment_type, protocol_version,
              canonical_payload, salt, commitment, created_at
       FROM commitment_openings
       WHERE evidence_id = $1
       ORDER BY created_at ASC`,
      [evidenceId]
    ),
    query(
      'SELECT * FROM examination_reports WHERE evidence_id = $1 ORDER BY created_at ASC',
      [evidenceId]
    ),
    query(
      `SELECT operation_id, operation_type, expected_tx_id, submitted_tx_id,
              required_signers, status, created_at, updated_at
       FROM transaction_operations
       WHERE evidence_id = $1
       ORDER BY created_at ASC`,
      [evidenceId]
    ),
  ]);

  res.json({
    institution: {
      institution_id: process.env.INSTITUTION_ID,
      institution_name: process.env.INSTITUTION_NAME,
    },
    evidence: evRes.rows[0],
    events: eventsRes.rows,
    commitment_openings: openingsRes.rows,
    examination_reports: reportsRes.rows,
    blockchain_operations: opsRes.rows,
  });
});

export default router;