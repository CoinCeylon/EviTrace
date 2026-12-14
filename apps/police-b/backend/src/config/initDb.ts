import { query } from './db.js';

export async function initDb(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS evidence (
      evidence_id VARCHAR(64) PRIMARY KEY,
      case_id VARCHAR(64) NOT NULL,
      description TEXT NOT NULL,
      evidence_type VARCHAR(100) NOT NULL,
      collection_date TIMESTAMPTZ,
      location VARCHAR(255),
      collecting_officer VARCHAR(150),
      condition VARCHAR(150),
      seal_ref VARCHAR(100),
      file_path TEXT,
      file_hash VARCHAR(64),
      current_status VARCHAR(50) NOT NULL DEFAULT 'REGISTERED',
      policy_id VARCHAR(64),
      asset_name VARCHAR(128),
      asset_unit VARCHAR(192),
      evidence_commitment VARCHAR(64),
      case_link_commitment VARCHAR(64),
      current_state_tx_id VARCHAR(128),
      current_state_output_index INTEGER,
      current_version BIGINT,
      on_chain_custodian VARCHAR(64),
      pending_recipient VARCHAR(64),
      verification_status VARCHAR(32) NOT NULL DEFAULT 'OFF_CHAIN_ONLY',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    ALTER TABLE evidence
      ADD COLUMN IF NOT EXISTS policy_id VARCHAR(64),
      ADD COLUMN IF NOT EXISTS asset_name VARCHAR(128),
      ADD COLUMN IF NOT EXISTS asset_unit VARCHAR(192),
      ADD COLUMN IF NOT EXISTS evidence_commitment VARCHAR(64),
      ADD COLUMN IF NOT EXISTS case_link_commitment VARCHAR(64),
      ADD COLUMN IF NOT EXISTS current_state_tx_id VARCHAR(128),
      ADD COLUMN IF NOT EXISTS current_state_output_index INTEGER,
      ADD COLUMN IF NOT EXISTS current_version BIGINT,
      ADD COLUMN IF NOT EXISTS on_chain_custodian VARCHAR(64),
      ADD COLUMN IF NOT EXISTS pending_recipient VARCHAR(64),
      ADD COLUMN IF NOT EXISTS verification_status VARCHAR(32) NOT NULL DEFAULT 'OFF_CHAIN_ONLY';
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS events (
      event_id VARCHAR(64) PRIMARY KEY,
      evidence_id VARCHAR(64) NOT NULL REFERENCES evidence(evidence_id) ON DELETE CASCADE,
      event_type VARCHAR(64) NOT NULL,
      from_institution VARCHAR(64) NOT NULL,
      to_institution VARCHAR(64),
      officer_name VARCHAR(64),
      recorded_condition VARCHAR(150),
      event_timestamp TIMESTAMPTZ NOT NULL,
      event_hash VARCHAR(64) NOT NULL,
      signature TEXT NOT NULL,
      tx_id VARCHAR(128),
      tx_status VARCHAR(20) NOT NULL DEFAULT 'Pending'
        CHECK (tx_status IN ('Pending', 'Submitted', 'Confirmed', 'Failed')),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS institutions (
      institution_id VARCHAR(64) PRIMARY KEY,
      institution_name VARCHAR(150) NOT NULL,
      api_url TEXT NOT NULL,
      api_key VARCHAR(128),
      public_key TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    ALTER TABLE institutions
      ADD COLUMN IF NOT EXISTS api_key VARCHAR(128);
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS examination_reports (
      report_id VARCHAR(64) PRIMARY KEY,
      evidence_id VARCHAR(64) NOT NULL REFERENCES evidence(evidence_id) ON DELETE CASCADE,
      gad_institution_id VARCHAR(64) NOT NULL,
      examiner_id VARCHAR(128),
      examiner_name VARCHAR(150),
      report_summary TEXT,
      report_file_hash VARCHAR(64) NOT NULL,
      report_commitment VARCHAR(64),
      salt VARCHAR(64),
      tx_id VARCHAR(128),
      tx_status VARCHAR(20) NOT NULL DEFAULT 'Pending',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS commitment_openings (
      opening_id VARCHAR(64) PRIMARY KEY,
      evidence_id VARCHAR(64) NOT NULL REFERENCES evidence(evidence_id) ON DELETE CASCADE,
      event_id VARCHAR(64) REFERENCES events(event_id) ON DELETE SET NULL,
      commitment_type VARCHAR(32) NOT NULL,
      protocol_version VARCHAR(32) NOT NULL DEFAULT 'v1',
      canonical_payload JSONB NOT NULL,
      salt VARCHAR(64) NOT NULL,
      commitment VARCHAR(64) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS transaction_operations (
      operation_id VARCHAR(64) PRIMARY KEY,
      operation_type VARCHAR(40) NOT NULL,
      evidence_id VARCHAR(64) REFERENCES evidence(evidence_id) ON DELETE CASCADE,
      event_id VARCHAR(64) REFERENCES events(event_id) ON DELETE SET NULL,
      unsigned_tx_cbor TEXT NOT NULL,
      signed_tx_cbor TEXT,
      expected_tx_id VARCHAR(128) NOT NULL,
      submitted_tx_id VARCHAR(128),
      required_signers JSONB NOT NULL,
      collected_signatures JSONB NOT NULL DEFAULT '{}'::jsonb,
      expected_state JSONB,
      status VARCHAR(32) NOT NULL DEFAULT 'AWAITING_SIGNATURES'
        CHECK (status IN (
          'AWAITING_SIGNATURES',
          'READY_FOR_SUBMISSION',
          'SUBMITTED',
          'CONFIRMED',
          'VERIFIED',
          'RECONCILIATION_REQUIRED',
          'FAILED'
        )),
      last_error TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS utxo_reservations (
      tx_hash VARCHAR(64) NOT NULL,
      output_index INTEGER NOT NULL,
      operation_id VARCHAR(64) NOT NULL REFERENCES transaction_operations(operation_id) ON DELETE CASCADE,
      purpose VARCHAR(32) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED')),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tx_hash, output_index)
    );
  `);

  console.log(`[${process.env.INSTITUTION_ID}] Database tables verified/created.`);
}