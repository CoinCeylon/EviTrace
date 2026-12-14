import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
import { generateId } from '../utils/crypto.js';


function canonicalJson(value: unknown): string {
    if (value === null || typeof value !== 'object'){
        return JSON.stringify(value, (_k, v) => typeof v === 'bigint' ? v.toString() : v);
    }

    if (Array.isArray(value)) {
        return `[${value.map(canonicalJson).join(',')}]`;
    }

    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const entries = sortedKeys.map(
        (key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`
    );
    return `${entries.join(',')}`;
}

export function computeSaltedCommitment(
    domain: string,
    payload: Record<string, unknown>,
    saltHex?: string
) : {commitment: string, salt: string} {
    
    const salt = saltHex ?? crypto.randomBytes(32).toString('hex');
    const commitment = crypto
        .createHash('sha256')
        .update(domain)
        .update('\0')
        .update(canonicalJson(payload))
        .update('\0')
        .update(Buffer.from(salt, 'hex'))
        .digest('hex')

    return { commitment, salt };
}

export async function persistentCommitmentOpening (
    client: PoolClient,
    params: {
        evidenceId: string,
        eventId: string | null,
        commitmentType: 'CASE_LINK' | 'EVIDENCE' | 'EVENT';
        canonicalPayload: Record<string, unknown>;
        salt: string;
        commitment: string;
    }
) : Promise<void> {
    const openingId = generateId('OPN');
    await client.query (
        `INSERT INTO commitment_openings (
            opening_id, evidence_id, event_id, commitment_type,
            protocol_version, canonical_payload, salt, commitment
        ) VALUES ($1, $2, $3, $4, 'v1', $5::jsonb, $6, $7)`,
        [
            openingId,
            params.evidenceId,
            params.eventId,
            params.commitmentType,
            params.canonicalPayload,
            params.salt,
            params.commitment,
        ]
    );
}