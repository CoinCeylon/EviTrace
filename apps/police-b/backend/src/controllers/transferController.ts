import type { Request, Response } from 'express';
import { pool } from '../config/db.js';
import {
    generateId,
    hashEventPayload,
    signEventHash,
} from '../utils/crypto.js';

// Configure all file statuses
const TRANSFERABLE_STATUSES = new Set(['REGISTERED', 'IN_CUSTODY']);

// Initiate evidence transfer
export async function initiateTransfer(req: Request, res: Response) : Promise<void> {
    const evidenceId = String(req.params.id);
    const {
        to_institution,
        officer_name,
        recorded_condition,
    } = (req.body ?? {}) as Record<string, string | undefined>;

    if (!to_institution || !officer_name) {
        res.status(400).json({
            error: "Missing required fields: to_institution, officer_name",
        });    
        return;
    }

    const fromInstitution = process.env.INSTITUTION_ID || 'POLICE_B';
    
    if (to_institution === fromInstitution){
        res.status(400).json({
            error: "Cannot initiate transfer within same insitution",    
        });
        return;
    }

    const client = await pool.connect();

    try {
        await pool.query('BEGIN');

        // Lock the evidence row to prevent concurrent transfer race conditions        
        const existingResult = await client.query(
            'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
            [evidenceId]     
        );
        
        if (existingResult.rowCount === 0){
            await client.query('ROLLBACK');
            res.status(404).json({ error: `Evidence {evidenceId} not found.`});
            return;
        }

        const evidence = existingResult.rows[0];

        if(!TRANSFERABLE_STATUSES.has(evidence.current_status)) {
            await client.query('ROLLBACK');
            res.status(409).json({ error: `Evidence ${evidenceId} cannot be transferred while in stauts ${evidence.current_status}` });
            return;
        }

        const eventId = generateId('EVT');
        const eventTimestamp = new Date().toISOString();
        const recordCondition = recorded_condition ?? evidence.condition ?? null;

        const eventPayload = {
            event_id: eventId,
            evidence_id: evidenceId,
            case_id: evidence.case_id,
            event_type: 'TRANSFER INITIATED',
            from_institution: fromInstitution,
            to_institution,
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
                condition = COALESCE($2, condition)
            WHERE evidence_id = $1
            RETURNING *`,
            [evidenceId, recorded_condition ?? null]
        );
        
        const eventResult = await client.query(
        `INSERT INTO events (
            event_id, evidence_id, event_type, from_institution, to_institution, officer_name, recorded_condition, event_timestamp, event_hash, signature, tx_status)
             VALUES ($1, $2, 'TRANSFER_INITIATED', $3, $4, $5, $6, $7, $8, $9, 'Pending') RETURNING *`,
        [
            eventId,
            evidenceId,
            fromInstitution,
            to_institution,
            officer_name,
            recordCondition,
            eventTimestamp,
            eventHash,
            signature,
        ]     
        );

        await client.query('COMMIT');

        res.status(200).json({
            message: 'Custody transfer initiated',
            evidence: updateEvidence.rows[0],
            event: eventResult.rows[0],
        });
    } catch (err: unknown) {
        await client.query('ROLLBACK');
        const message = err instanceof Error ? err.message : 'Failed to initiated evidence custody transfer';
        res.status(500).json({ error: message });
    } finally {
        client.release();
    }
}

export async function receiveTransfer (req: Request, res: Response): Promise<void>{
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
    } = (req.body ?? {}) as Record<string, string | undefined>;

    if (!from_institution || !officer_name) {
        res.status(400).json({
            error: 'Missing fields: from_institution and officer_name is required'
        });
        return;
    }

    const toInstitution = process.env.INSTITUTION_ID || 'POLICE_B';

    if(from_institution === toInstitution) {
        res.status(400).json({
            error: 'Cannot receive transactions from the same institution'
        });
        return;
    }

    const client = await pool.connect();

    try{
        await client.query('BEGIN');

        const existingResult = await client.query(
            'SELECT * FROM evidence WHERE evidence_id = $1 FOR UPDATE',
            [evidenceId]
        );

        let evidenceRow;

        if (existingResult.rowCount && existingResult.rowCount > 0){
            const existing = existingResult.rows[0];

            if (existing.current_status !== 'IN_TRANSIT'){
                await client.query('ROLLBACK');
                res.status(409).json({
                    error: `Evidence ${evidenceId} cannot be revieved while in status ${existing.current_status}`
                });
                return;
            }

            const updated = await client.query(
                `UPDATE evidence
                SET current_status = 'IN_CUSTODY',
                    condition = COALESCE($2, condition)
                WHERE evidence_id = $1
                RETURNING *`,
                [evidenceId, recorded_condition ?? null]
            );
            evidenceRow = updated.rows[0];
        } else {
            if (!case_id || !description || !evidence_type){
                await client.query('ROLLBACK');
                res.status(400).json({
                    error: 'Evidence not found locally. Please provide case_id, description and evidence_type'
                });
                return;
            }

            const inserted = await client.query(
                `INSERT INTO evidence (
                evidence_id, case_id, description, evidence_type, collection_date, 
                location, collecting_officer, condition, seal_ref, file_path, file_hash, current_status)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, $10, 'IN_CUSTODY') RETURNING *`,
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
            event_type: 'TRANSFER_receiveD',
            from_institution,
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
            event_id, evidence_id, event_type, from_institution, to_institution, officer_name, recorded_condition, event_timestamp, event_hash, signature, tx_status)
             VALUES ($1, $2, 'TRANSFER_INITIATED', $3, $4, $5, $6, $7, $8, $9, 'Pending') RETURNING *`,
        [
            eventId,
            evidenceId,
            from_institution,
            toInstitution,
            officer_name,
            recordCondition,
            eventTimestamp,
            eventHash,
            signature,
        ]     
        );
        
        await client.query('COMMIT');
        
        res.status(200).json({
            message: 'Custody transfer received',
            evidence: evidenceRow,
            event: eventResult.rows[0],
        });
    } catch (err: unknown){
        await client.query('ROLLBACK');
        const message = err instanceof Error ? err.message : 'Failed to receive the transfer';
        res.status(500).json({
            error: message
        });
    } finally {
        client.release();
    }
}